package com.example.ai.controller;

import com.example.ai.calls.AzuraCallService;
import com.example.ai.calls.CallService;
import com.example.ai.dto.AzuraAskRequest;
import com.example.ai.dto.CallRequest;
import com.example.ai.dto.CallSignal;
import com.example.ai.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.SimpMessageHeaderAccessor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.stereotype.Controller;

import java.security.Principal;

/** {@code /app/call/{roomId}/...}: membership is checked by JwtWebSocketAuthInterceptor before this runs. */
@Controller
@RequiredArgsConstructor
public class CallWebSocketController {

    private final CallService calls;
    private final AzuraCallService azura;

    @MessageMapping("/call/{roomId}/join")
    public void join(@DestinationVariable String roomId, Principal principal, CallRequest request,
                     @Header(SimpMessageHeaderAccessor.SESSION_ID_HEADER) String sessionId) {
        User user = user(principal);
        if (user == null || request == null) return;
        calls.join(roomId, user.getId(), user.getDisplayName(), sessionId, request.clientId());
    }

    @MessageMapping("/call/{roomId}/leave")
    public void leave(@DestinationVariable String roomId, Principal principal, CallRequest request) {
        User user = user(principal);
        if (user == null || request == null) return;
        calls.leave(roomId, user.getId(), request.clientId());
    }

    @MessageMapping("/call/{roomId}/mute")
    public void mute(@DestinationVariable String roomId, Principal principal, CallRequest request) {
        User user = user(principal);
        if (user == null || request == null || request.muted() == null) return;
        calls.setMuted(roomId, user.getId(), request.muted());
    }

    @MessageMapping("/call/{roomId}/decline")
    public void decline(@DestinationVariable String roomId, Principal principal) {
        User user = user(principal);
        if (user == null) return;
        calls.decline(roomId, user.getId(), user.getDisplayName());
    }

    @MessageMapping("/call/{roomId}/signal")
    public void signal(@DestinationVariable String roomId, Principal principal, CallSignal signal) {
        User user = user(principal);
        if (user == null) return;
        calls.relay(roomId, user.getId(), signal);
    }

    @MessageMapping("/call/{roomId}/azura/add")
    public void addAzura(@DestinationVariable String roomId, Principal principal) {
        User user = user(principal);
        if (user != null) azura.add(roomId, user.getId());
    }

    @MessageMapping("/call/{roomId}/azura/remove")
    public void removeAzura(@DestinationVariable String roomId, Principal principal) {
        User user = user(principal);
        if (user != null) azura.remove(roomId, user.getId());
    }

    @MessageMapping("/call/{roomId}/azura/listening")
    public void listening(@DestinationVariable String roomId, Principal principal, AzuraAskRequest request) {
        User user = user(principal);
        if (user == null) return;
        boolean on = request == null || request.listening() == null || request.listening();
        azura.listening(roomId, user.getId(), user.getDisplayName(), on);
    }

    @MessageMapping("/call/{roomId}/azura/ask")
    public void ask(@DestinationVariable String roomId, Principal principal, AzuraAskRequest request) {
        User user = user(principal);
        if (user == null || request == null) return;
        azura.ask(roomId, user.getId(), user.getDisplayName(), request.question());
    }

    @MessageMapping("/call/{roomId}/azura/stop")
    public void stopAzura(@DestinationVariable String roomId, Principal principal) {
        User user = user(principal);
        if (user != null) azura.stop(roomId, user.getId(), user.getDisplayName());
    }

    private static User user(Principal principal) {
        return principal instanceof UsernamePasswordAuthenticationToken auth && auth.getPrincipal() instanceof User u
                ? u : null;
    }
}
