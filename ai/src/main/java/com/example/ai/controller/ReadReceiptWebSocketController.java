package com.example.ai.controller;

import com.example.ai.dto.ReadRequest;
import com.example.ai.services.ReadReceiptService;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.stereotype.Controller;

import java.security.Principal;

/** {@code /app/read/{roomId}}: membership is checked by JwtWebSocketAuthInterceptor before this runs. */
@Controller
@RequiredArgsConstructor
public class ReadReceiptWebSocketController {

    private final ReadReceiptService readReceipts;

    @MessageMapping("/read/{roomId}")
    public void markRead(@DestinationVariable String roomId, Principal principal, ReadRequest request) {
        if (principal == null || request == null) return;
        readReceipts.markRead(roomId, principal.getName(), request.messageId());
    }
}
