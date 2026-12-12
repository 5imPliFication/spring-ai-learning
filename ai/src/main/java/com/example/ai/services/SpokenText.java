package com.example.ai.services;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Turns a streamed reply into sentences that can be spoken one by one, so a voice call hears the first sentence
 * while the rest is still being written.
 */
public final class SpokenText {

    private static final Pattern URL = Pattern.compile("https?://\\S+");
    private static final Pattern MARKDOWN_LINK = Pattern.compile("\\[([^\\]]+)]\\([^)]*\\)");
    private static final Pattern CODE_BLOCK = Pattern.compile("```[\\s\\S]*?(```|$)");
    private static final Pattern MARKUP = Pattern.compile("[*_`#>~]+");
    private static final Pattern LIST_MARKER = Pattern.compile("(?m)^\\s*(?:[-•]|\\d+[.)])\\s+");
    private static final Pattern SPACES = Pattern.compile("\\s+");

    private SpokenText() {
    }

    /** Complete sentences found in {@code text} from {@code from} on, and where the unfinished rest starts. */
    public record Split(List<String> sentences, int next) {
    }

    /**
     * A sentence ends at {@code . ! ?} followed by whitespace (so "3.5" and "e.g.x" don't split), or at a line break.
     * The end of the text is not a sentence end: more may still arrive. Call {@link #rest} for the final piece.
     */
    public static Split sentences(String text, int from) {
        List<String> out = new ArrayList<>();
        int start = from;
        for (int i = from; i < text.length(); i++) {
            char c = text.charAt(i);
            boolean end = c == '\n'
                    || ((c == '.' || c == '!' || c == '?') && i + 1 < text.length() && Character.isWhitespace(text.charAt(i + 1)));
            if (!end) continue;
            String sentence = forSpeech(text.substring(start, i + 1));
            if (!sentence.isEmpty()) out.add(sentence);
            start = i + 1;
        }
        return new Split(out, start);
    }

    /** Whatever is left after the last sentence end, once the reply is complete. */
    public static String rest(String text, int from) {
        return from >= text.length() ? "" : forSpeech(text.substring(from));
    }

    /** Text as it should be read: no markdown, links reduced to their words, URLs dropped. */
    public static String forSpeech(String text) {
        String t = CODE_BLOCK.matcher(text).replaceAll(" ");
        t = MARKDOWN_LINK.matcher(t).replaceAll("$1");
        t = URL.matcher(t).replaceAll("the link in chat");
        t = LIST_MARKER.matcher(t).replaceAll("");
        t = MARKUP.matcher(t).replaceAll("");
        return SPACES.matcher(t).replaceAll(" ").trim();
    }
}
