package com.example.ai.repository;

import com.example.ai.entity.RoomMessage;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface RoomMessageRepository extends JpaRepository<RoomMessage, Long> {
    List<RoomMessage> findByRoomIdAndDeletedAtIsNullOrderByCreatedAtAsc(String roomId);
    List<RoomMessage> findByRoomIdAndDeletedAtIsNullOrderByCreatedAtDesc(String roomId, Pageable pageable);
    List<RoomMessage> findTop200ByRoomIdAndDeletedAtIsNullOrderByCreatedAtDesc(String roomId);

    /** Newest-first page of a room's messages (deleted ones included, shown as tombstones). */
    List<RoomMessage> findByRoomIdOrderByIdDesc(String roomId, Pageable pageable);

    /** Newest-first page of messages older than {@code beforeId}: the cursor for "load older". */
    List<RoomMessage> findByRoomIdAndIdLessThanOrderByIdDesc(String roomId, Long beforeId, Pageable pageable);

    long countByCreatedAtGreaterThanEqualAndDeletedAtIsNull(Instant since);

    void deleteByRoomId(String roomId);

    @Query("SELECT COALESCE(SUM(m.totalTokens), 0) FROM RoomMessage m WHERE m.createdAt >= :since AND m.deletedAt IS NULL")
    long sumTotalTokensSince(@Param("since") Instant since);
}
