package com.example.ai.repository;

import com.example.ai.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface UserRepository extends JpaRepository<User, String> {
    Optional<User> findByUsername(String username);
    Optional<User> findByUsernameAndDeletedAtIsNull(String username);
    boolean existsByUsername(String username);
    boolean existsByEmail(String email);

    @Query("SELECT u FROM User u WHERE u.deletedAt IS NULL AND (LOWER(u.username) LIKE LOWER(CONCAT('%', :query, '%')) OR LOWER(u.displayName) LIKE LOWER(CONCAT('%', :query, '%')))")
    List<User> searchUsers(@Param("query") String query);

    @Modifying
    @Transactional // also called outside a service transaction (e.g. presence going offline)
    @Query("UPDATE User u SET u.lastActiveAt = :now WHERE u.id IN :ids")
    int bulkUpdateLastActiveAt(@Param("now") Instant now, @Param("ids") Collection<String> ids);

    long countByDeletedAtIsNull();
    long countByLastActiveAtGreaterThanEqualAndDeletedAtIsNull(Instant since);
    List<User> findByDeletedAtIsNull();
}
