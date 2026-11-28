package com.example.ai.services;

import com.example.ai.config.JwtUtil;
import com.example.ai.dto.AuthResponse;
import com.example.ai.dto.LoginRequest;
import com.example.ai.dto.RegisterRequest;
import com.example.ai.entity.User;
import com.example.ai.exception.InvalidCredentialsException;
import com.example.ai.exception.InvalidRefreshTokenException;
import com.example.ai.exception.InvalidRefreshTokenException.Reason;
import com.example.ai.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuthService {

    /** What the controller needs to answer: the JSON body plus the refresh token for the cookie. */
    public record Session(AuthResponse body, RefreshTokenService.Issued refreshToken) {
    }

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtil jwtUtil;
    private final RefreshTokenService refreshTokenService;

    @Transactional
    public Session register(RegisterRequest request, String userAgent) {
        if (userRepository.existsByUsername(request.username())) {
            throw new IllegalArgumentException("Username already taken");
        }

        String normalizedEmail = request.email().trim().toLowerCase();
        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new IllegalArgumentException("Email already registered");
        }

        User user = User.builder()
                .id(UUID.randomUUID().toString())
                .username(request.username())
                .password(passwordEncoder.encode(request.password()))
                .displayName(request.displayName())
                .email(normalizedEmail)
                .role("USER")
                .build();

        userRepository.save(user);
        return new Session(body(user), refreshTokenService.issue(user.getId(), userAgent));
    }

    @Transactional
    public Session login(LoginRequest request, String userAgent) {
        User user = userRepository.findByUsernameAndDeletedAtIsNull(request.username())
                .orElseThrow(InvalidCredentialsException::new);

        if (!passwordEncoder.matches(request.password(), user.getPassword())) {
            throw new InvalidCredentialsException();
        }
        return new Session(body(user), refreshTokenService.issue(user.getId(), userAgent));
    }

    /**
     * Rotates the refresh token and mints a new access token from the user's current record,
     * so role or name changes take effect at the next refresh, and deleted accounts can't refresh at all.
     */
    @Transactional(noRollbackFor = InvalidRefreshTokenException.class)
    public Session refresh(String rawRefreshToken, String userAgent) {
        RefreshTokenService.Issued next = refreshTokenService.rotate(rawRefreshToken, userAgent);
        User user = userRepository.findById(next.userId())
                .filter(u -> u.getDeletedAt() == null)
                .orElse(null);
        if (user == null) {
            refreshTokenService.revokeAll(next.userId());
            throw new InvalidRefreshTokenException(Reason.USER_GONE);
        }
        return new Session(body(user), next);
    }

    public void logout(String rawRefreshToken) {
        refreshTokenService.revokeSession(rawRefreshToken);
    }

    public int logoutEverywhere(String userId) {
        return refreshTokenService.revokeAll(userId);
    }

    private AuthResponse body(User user) {
        return new AuthResponse(jwtUtil.generateToken(user), user.getId(), user.getUsername(), user.getDisplayName(),
                user.getRole(), user.getEmail(), jwtUtil.accessTokenTtl().toSeconds());
    }
}
