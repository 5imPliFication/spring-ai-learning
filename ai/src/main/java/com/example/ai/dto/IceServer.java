package com.example.ai.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/** One entry of {@code RTCConfiguration.iceServers}, in the shape browsers expect. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record IceServer(List<String> urls, String username, String credential) {
}
