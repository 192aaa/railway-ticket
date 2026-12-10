package com.example.demo.search;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** ES 启用时，应用就绪后台全量灌一次索引；失败不阻断启动（搜索会降级 LIKE）。 */
@Component
@ConditionalOnProperty(name = "app.search.es.enabled", havingValue = "true")
public class EsIndexInitializer {

    private static final Logger log = LoggerFactory.getLogger(EsIndexInitializer.class);

    private final EsSearchService esSearchService;

    public EsIndexInitializer(EsSearchService esSearchService) {
        this.esSearchService = esSearchService;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void reindexOnStartup() {
        try {
            int count = esSearchService.reindexAll();
            log.info("启动全量索引完成，共 {} 条文档", count);
        } catch (Exception e) {
            log.warn("启动全量索引失败，搜索将降级为 MySQL LIKE: {}", e.getMessage());
        }
    }
}
