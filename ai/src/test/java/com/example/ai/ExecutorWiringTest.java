package com.example.ai;

import com.example.ai.config.AiExecutorConfig;
import com.example.ai.support.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.messaging.support.ExecutorSubscribableChannel;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The AI pool must stay private to AI replies. When it was the only executor bean, Spring Boot used it for the
 * STOMP channels too, so chat messages queued behind blocking model calls.
 */
@IntegrationTest
class ExecutorWiringTest {

    @Autowired
    ApplicationContext context;

    @Test
    void stompChannelsDoNotRunOnTheAiPool() {
        Object aiPool = context.getBean(AiExecutorConfig.AI_EXECUTOR);
        for (String channel : new String[]{"clientInboundChannel", "clientOutboundChannel"}) {
            java.util.concurrent.Executor executor = context.getBean(channel, ExecutorSubscribableChannel.class).getExecutor();
            assertThat(executor).as(channel).isNotNull().isNotSameAs(aiPool);
        }
    }
}
