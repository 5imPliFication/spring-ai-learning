package com.example.ai;

import com.example.ai.entity.RefreshToken;
import com.example.ai.repository.RefreshTokenRepository;
import com.example.ai.support.IntegrationTest;
import com.example.ai.support.TestUsers;
import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.Instant;
import java.util.List;

import static com.example.ai.support.TestUsers.uniqueIp;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@IntegrationTest
class RefreshTokenIntegrationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    RefreshTokenRepository tokens;

    /** Registers a user and returns the refresh cookie value set by the response. */
    private String[] registerWithCookie(String prefix) throws Exception {
        String name = prefix + "_" + java.util.UUID.randomUUID().toString().substring(0, 8);
        MockHttpServletResponse res = mvc.perform(post("/api/v1/auth/register").with(uniqueIp())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"%s","password":"password123","displayName":"%s","email":"%s@example.com"}
                                """.formatted(name, prefix, name)))
                .andExpect(status().isOk())
                .andReturn().getResponse();
        return new String[]{cookieValue(res), JsonPath.read(res.getContentAsString(), "$.token"), name};
    }

    private static String setCookieHeader(MockHttpServletResponse res) {
        return res.getHeaders(HttpHeaders.SET_COOKIE).stream()
                .filter(h -> h.startsWith("refresh_token=")).findFirst().orElseThrow();
    }

    private static String cookieValue(MockHttpServletResponse res) {
        String header = setCookieHeader(res);
        return header.substring("refresh_token=".length(), header.indexOf(';'));
    }

    private MockHttpServletRequestBuilder refresh(String cookie) {
        return post("/api/v1/auth/refresh").with(uniqueIp())
                .header("X-Requested-With", "XMLHttpRequest")
                .header(HttpHeaders.ORIGIN, "http://localhost:5173")
                .cookie(new Cookie("refresh_token", cookie));
    }

    @Test
    void loginSetsAHardenedRefreshCookieAndAShortAccessToken() throws Exception {
        var user = TestUsers.register(mvc, "cookie");
        MockHttpServletResponse res = mvc.perform(post("/api/v1/auth/login").with(uniqueIp())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"%s\"}".formatted(user.username(), user.password())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.expiresInSeconds").value(900))
                .andReturn().getResponse();

        String header = setCookieHeader(res);
        assertThat(header).contains("HttpOnly", "Secure", "SameSite=None", "Path=/api/v1/auth", "Max-Age=");
        assertThat(res.getContentAsString()).as("refresh token never in the body").doesNotContain(cookieValue(res));
        assertThat(tokens.findByTokenHash(sha256(cookieValue(res)))).as("only the hash is stored").isPresent();
    }

    @Test
    void refreshRotatesTheCookieAndReturnsAWorkingAccessToken() throws Exception {
        String[] reg = registerWithCookie("rot");
        MockHttpServletResponse res = mvc.perform(refresh(reg[0]))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value(reg[2]))
                .andReturn().getResponse();
        String next = cookieValue(res);
        assertThat(next).isNotEqualTo(reg[0]);

        String access = JsonPath.read(res.getContentAsString(), "$.token");
        mvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + access))
                .andExpect(status().isOk());

        mvc.perform(refresh(next)).andExpect(status().isOk());
    }

    @Test
    void reusingAnOldTokenAfterTheGraceWindowRevokesTheWholeFamily() throws Exception {
        String[] reg = registerWithCookie("reuse");
        String second = cookieValue(mvc.perform(refresh(reg[0])).andExpect(status().isOk()).andReturn().getResponse());

        // Pretend the first rotation happened long ago, so a replay of the first token is theft, not a tab race.
        RefreshToken first = tokens.findByTokenHash(sha256(reg[0])).orElseThrow();
        first.setRotatedAt(Instant.now().minusSeconds(120));
        tokens.save(first);

        mvc.perform(refresh(reg[0]))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.reason").value("REUSED"));
        // The legitimate holder's newer token is now dead too.
        mvc.perform(refresh(second))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.reason").value("REVOKED"));
    }

    @Test
    void twoTabsRefreshingWithTheSameCookieAtOnceBothSucceed() throws Exception {
        String[] reg = registerWithCookie("tabs");
        mvc.perform(refresh(reg[0])).andExpect(status().isOk());
        mvc.perform(refresh(reg[0])).andExpect(status().isOk()); // within the grace window
    }

    @Test
    void expiredRefreshTokenIsRejectedAndTheCookieCleared() throws Exception {
        String[] reg = registerWithCookie("exp");
        RefreshToken t = tokens.findByTokenHash(sha256(reg[0])).orElseThrow();
        t.setExpiresAt(Instant.now().minusSeconds(1));
        tokens.save(t);

        MockHttpServletResponse res = mvc.perform(refresh(reg[0]))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.reason").value("EXPIRED"))
                .andReturn().getResponse();
        assertThat(setCookieHeader(res)).contains("Max-Age=0");
    }

    @Test
    void missingOrUnknownCookieIs401() throws Exception {
        mvc.perform(post("/api/v1/auth/refresh").with(uniqueIp()).header("X-Requested-With", "XMLHttpRequest"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.reason").value("MISSING"));
        mvc.perform(refresh("not-a-real-token"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.reason").value("UNKNOWN"));
    }

    @Test
    void crossSiteRefreshIsRefused() throws Exception {
        String[] reg = registerWithCookie("csrf");
        mvc.perform(post("/api/v1/auth/refresh").with(uniqueIp()).cookie(new Cookie("refresh_token", reg[0]))
                        .header(HttpHeaders.ORIGIN, "http://localhost:5173"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/auth/refresh").with(uniqueIp()).cookie(new Cookie("refresh_token", reg[0]))
                        .header("X-Requested-With", "XMLHttpRequest")
                        .header(HttpHeaders.ORIGIN, "https://evil.example"))
                .andExpect(status().isForbidden());
        // The token is untouched and still works from our own origin.
        mvc.perform(refresh(reg[0])).andExpect(status().isOk());
    }

    @Test
    void logoutEndsTheSession() throws Exception {
        String[] reg = registerWithCookie("bye");
        MockHttpServletResponse res = mvc.perform(post("/api/v1/auth/logout").with(uniqueIp())
                        .header("X-Requested-With", "XMLHttpRequest")
                        .cookie(new Cookie("refresh_token", reg[0])))
                .andExpect(status().isNoContent())
                .andReturn().getResponse();
        assertThat(setCookieHeader(res)).contains("Max-Age=0");

        mvc.perform(refresh(reg[0])).andExpect(status().isUnauthorized());
    }

    @Test
    void logoutEverywhereRevokesEverySession() throws Exception {
        String[] reg = registerWithCookie("all");
        String otherDevice = cookieValue(mvc.perform(post("/api/v1/auth/login").with(uniqueIp())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"password123\"}".formatted(reg[2])))
                .andReturn().getResponse());

        mvc.perform(post("/api/v1/auth/logout-all").with(uniqueIp())
                        .header("X-Requested-With", "XMLHttpRequest")
                        .header("Authorization", "Bearer " + reg[1]))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.revokedSessions").value(2));

        mvc.perform(refresh(reg[0])).andExpect(status().isUnauthorized());
        mvc.perform(refresh(otherDevice)).andExpect(status().isUnauthorized());
    }

    @Test
    void deletedAccountCanNeitherRefreshNorLogIn() throws Exception {
        String[] reg = registerWithCookie("gone");
        mvc.perform(delete("/api/v1/users/me").header("Authorization", "Bearer " + reg[1]))
                .andExpect(status().isNoContent());

        mvc.perform(refresh(reg[0])).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/login").with(uniqueIp())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"password123\"}".formatted(reg[2])))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void storedHashesAreNeverTheRawToken() throws Exception {
        String[] reg = registerWithCookie("hash");
        List<String> hashes = tokens.findAll().stream().map(RefreshToken::getTokenHash).toList();
        assertThat(hashes).doesNotContain(reg[0]).contains(sha256(reg[0]));
    }

    private static String sha256(String raw) throws Exception {
        byte[] d = java.security.MessageDigest.getInstance("SHA-256").digest(raw.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        return java.util.HexFormat.of().formatHex(d);
    }
}
