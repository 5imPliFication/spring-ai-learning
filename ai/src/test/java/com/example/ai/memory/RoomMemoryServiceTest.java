package com.example.ai.memory;

import com.example.ai.entity.RoomMessage;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class RoomMemoryServiceTest {

    JdbcTemplate jdbc = mock(JdbcTemplate.class);

    @SuppressWarnings("unchecked")
    private RoomMemoryService service(boolean enabled) {
        var props = new RoomMemoryProperties(enabled, null, null, null, null, null, null, null, null);
        return new RoomMemoryService(jdbc, props, mock(ObjectProvider.class), new SimpleMeterRegistry());
    }

    @Test
    void staysOffWithoutPgvectorAndNeverTouchesTheSchema() {
        when(jdbc.queryForObject(anyString(), eq(Integer.class))).thenReturn(0);
        RoomMemoryService memory = service(true);

        memory.start();

        assertThat(memory.isReady()).isFalse();
        verify(jdbc, never()).execute(anyString());
        assertThat(memory.recall("r", "anything", 10L, 5)).isEmpty();
    }

    @Test
    void staysOffWhenTheExtensionCannotBeCreated() {
        when(jdbc.queryForObject(anyString(), eq(Integer.class))).thenReturn(1);
        doThrow(new RuntimeException("permission denied to create extension")).when(jdbc).execute(anyString());

        assertThat(service(true).ensureSchema()).isFalse();
    }

    @Test
    void disabledByConfigDoesNothing() {
        RoomMemoryService memory = service(false);
        memory.start();
        verifyNoInteractions(jdbc);
        assertThat(memory.isReady()).isFalse();
    }

    @Test
    void schemaScriptSplitsIntoStatementsWithoutComments() {
        assertThat(RoomMemoryService.splitStatements("-- a comment; with semicolon\nCREATE X;\n\nCREATE Y (a int);\n"))
                .containsExactly("CREATE X", "CREATE Y (a int)");
    }

    @Test
    void onlyHumanTextWorthKeepingIsEmbedded() {
        RoomMemoryService memory = service(true);
        RoomMessage.RoomMessageBuilder base = RoomMessage.builder().id(1L).roomId("r").senderId("u").messageType("TEXT");
        assertThat(memory.isWorthRemembering(base.content("we meet at the lake house").build())).isTrue();
        assertThat(memory.isWorthRemembering(base.content("ok").build())).isFalse();
        assertThat(memory.isWorthRemembering(base.content("an AI reply that is long enough").senderId("ai-bot").build())).isFalse();
        assertThat(memory.isWorthRemembering(base.senderId("u").messageType("IMAGE").content("caption that is long").build())).isFalse();
    }

    @Test
    void vectorLiteralIsPgvectorSyntax() {
        assertThat(RoomMemoryService.toLiteral(new float[]{0.5f, -1f, 0f})).isEqualTo("[0.5,-1.0,0.0]");
    }

    @Test
    void meanPoolingIgnoresPaddingAndNormalises() {
        float[] v = OnnxTextEmbedder.meanPoolAndNormalise(new float[][]{{3, 0}, {1, 0}, {100, 100}}, new long[]{1, 1, 0});
        assertThat(v[0]).isEqualTo(1f);
        assertThat(v[1]).isEqualTo(0f);
    }
}
