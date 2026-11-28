package com.example.ai.repository;

import com.example.ai.entity.RoomMember;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface RoomMemberRepository extends JpaRepository<RoomMember, Long> {
    List<RoomMember> findByRoomId(String roomId);
    List<RoomMember> findByUserId(String userId);
    Optional<RoomMember> findByRoomIdAndUserId(String roomId, String userId);
    boolean existsByRoomIdAndUserId(String roomId, String userId);
    void deleteByRoomIdAndUserId(String roomId, String userId);
    void deleteByRoomId(String roomId);

    /**
     * Moves a member's read cursor forward to {@code messageId}; never backwards, so out-of-order or replayed
     * reports are harmless. Returns 1 if it moved (worth broadcasting), 0 otherwise.
     */
    @Modifying(clearAutomatically = true)
    @Query(value = """
            UPDATE room_members SET last_read_message_id = :messageId, last_read_at = :now
            WHERE room_id = :roomId AND user_id = :userId
              AND (last_read_message_id IS NULL OR last_read_message_id < :messageId)
            """, nativeQuery = true)
    int advanceReadCursor(@Param("roomId") String roomId, @Param("userId") String userId,
                          @Param("messageId") Long messageId, @Param("now") Instant now);
}
