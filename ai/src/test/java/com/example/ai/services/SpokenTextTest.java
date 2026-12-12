package com.example.ai.services;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class SpokenTextTest {

    @Test
    void emitsOnlyFinishedSentencesAndRemembersWhereItStopped() {
        String text = "Sure. Tomorrow you have two meetings! The first is at 9";
        SpokenText.Split split = SpokenText.sentences(text, 0);
        assertThat(split.sentences()).containsExactly("Sure.", "Tomorrow you have two meetings!");
        assertThat(text.substring(split.next())).isEqualTo(" The first is at 9");

        String more = text + ".30 with Sam. ";
        SpokenText.Split next = SpokenText.sentences(more, split.next());
        assertThat(next.sentences()).containsExactly("The first is at 9.30 with Sam.");
        assertThat(SpokenText.rest(more, next.next())).isEmpty();
    }

    @Test
    void decimalsAndTrailingDotDontSplitEarly() {
        assertThat(SpokenText.sentences("It costs 3.50 each.", 0).sentences()).isEmpty();
        assertThat(SpokenText.rest("It costs 3.50 each.", 0)).isEqualTo("It costs 3.50 each.");
    }

    @Test
    void lineBreaksEndSentencesAndBlankLinesAreSkipped() {
        assertThat(SpokenText.sentences("First line\n\nSecond line\n", 0).sentences())
                .containsExactly("First line", "Second line");
    }

    @Test
    void markdownIsReadAsPlainWords() {
        assertThat(SpokenText.forSpeech("**Bold** and `code`, see [the docs](https://x.y) or https://a.b/c"))
                .isEqualTo("Bold and code, see the docs or the link in chat");
        assertThat(SpokenText.forSpeech("- one")).isEqualTo("one");
        assertThat(SpokenText.forSpeech("2. two")).isEqualTo("two");
    }
}
