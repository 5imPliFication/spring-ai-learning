package com.example.ai.calls;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class CallRegistryTest {

    CallRegistry registry = new CallRegistry(3, Clock.systemUTC());

    private List<String> users(String roomId) {
        return registry.participants(roomId).stream().map(CallRegistry.Participant::userId).toList();
    }

    @Test
    void callExistsWhileSomeoneIsInIt() {
        registry.join("r1", "a", "A", "s1", "tab-a");
        registry.join("r1", "b", "B", "s2", "tab-b");
        assertThat(users("r1")).containsExactly("a", "b");
        assertThat(registry.activeCalls()).isEqualTo(1);

        assertThat(registry.leave("r1", "a", "tab-a")).isTrue();
        assertThat(registry.leave("r1", "b", "tab-b")).isTrue();
        assertThat(registry.activeCalls()).isZero();
        assertThat(registry.participants("r1")).isEmpty();
    }

    @Test
    void joiningAnotherCallLeavesTheFirst() {
        registry.join("r1", "a", "A", "s1", "tab");
        CallRegistry.JoinResult result = registry.join("r2", "a", "A", "s1", "tab");
        assertThat(result.previousRoom()).isEqualTo("r1");
        assertThat(users("r1")).isEmpty();
        assertThat(users("r2")).containsExactly("a");
        assertThat(registry.participantCount()).isEqualTo(1);
    }

    @Test
    void fullCallRefusesNewcomersButNotThoseAlreadyIn() {
        registry.join("r1", "a", "A", "s1", "t1");
        registry.join("r1", "b", "B", "s2", "t2");
        registry.join("r1", "c", "C", "s3", "t3");

        assertThat(registry.join("r1", "d", "D", "s4", "t4").full()).isTrue();
        assertThat(users("r1")).containsExactly("a", "b", "c");
        assertThat(registry.join("r1", "c", "C", "s3", "t3").full()).isFalse(); // rejoin after reconnect
    }

    @Test
    void secondTabTakesTheCallOverAndTheFirstTabsLeaveIsIgnored() {
        registry.join("r1", "a", "A", "s1", "tab-1");
        CallRegistry.JoinResult result = registry.join("r1", "a", "A", "s2", "tab-2");
        assertThat(result.takenOver()).isTrue();

        assertThat(registry.leave("r1", "a", "tab-1")).isFalse();
        assertThat(users("r1")).containsExactly("a");
        // The old session closing doesn't drop the new tab either.
        assertThat(registry.removeSession("s1")).isEmpty();
        assertThat(users("r1")).containsExactly("a");
    }

    @Test
    void rejoinFromTheSameTabKeepsMuteState() {
        registry.join("r1", "a", "A", "s1", "tab");
        registry.setMuted("r1", "a", true);
        CallRegistry.JoinResult result = registry.join("r1", "a", "A", "s2", "tab");
        assertThat(result.takenOver()).isFalse();
        assertThat(registry.participants("r1").getFirst().muted()).isTrue();
    }

    @Test
    void muteReportsOnlyRealChanges() {
        registry.join("r1", "a", "A", "s1", "tab");
        assertThat(registry.setMuted("r1", "a", true)).isTrue();
        assertThat(registry.setMuted("r1", "a", true)).isFalse();
        assertThat(registry.setMuted("r1", "nobody", true)).isFalse();
    }

    @Test
    void closedSessionLeavesItsCall() {
        registry.join("r1", "a", "A", "s1", "t1");
        registry.join("r1", "b", "B", "s2", "t2");
        assertThat(registry.removeSession("s1")).containsExactly("r1");
        assertThat(users("r1")).containsExactly("b");
        assertThat(registry.roomOf("a")).isEmpty();
    }
}
