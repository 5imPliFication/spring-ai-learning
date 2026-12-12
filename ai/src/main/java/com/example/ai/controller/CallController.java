package com.example.ai.controller;

import com.example.ai.calls.CallService;
import com.example.ai.dto.CallParticipant;
import com.example.ai.dto.IceServer;
import com.example.ai.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/calls")
@RequiredArgsConstructor
public class CallController {

    private final CallService calls;

    /** Calls going on in my rooms: roomId → who's in it. */
    @GetMapping
    public Map<String, List<CallParticipant>> active(@AuthenticationPrincipal User user) {
        return calls.activeCallsFor(user.getId());
    }

    /** STUN/TURN servers for RTCPeerConnection; TURN credentials expire, so fetch this per call. */
    @GetMapping("/ice-servers")
    public Map<String, List<IceServer>> iceServers(@AuthenticationPrincipal User user) {
        return Map.of("iceServers", calls.iceServers(user.getId()));
    }
}
