package com.example.demo.search;

import com.example.demo.entity.Station;
import com.example.demo.entity.Train;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/**
 * 索引同步门面：ES 启用时委托给 EsSearchService，未启用时 no-op。
 * 供管理端 CRUD 后调用，保持调用方无需关心 ES 是否开启。
 */
@Component
public class SearchIndexer {

    private static final Logger log = LoggerFactory.getLogger(SearchIndexer.class);

    private final ObjectProvider<EsSearchService> esProvider;

    public SearchIndexer(ObjectProvider<EsSearchService> esProvider) {
        this.esProvider = esProvider;
    }

    public void upsertStation(Station station) {
        EsSearchService es = esProvider.getIfAvailable();
        if (es == null) return;
        try {
            es.indexStation(station);
        } catch (Exception e) {
            log.warn("ES 站点索引同步失败（已忽略）: {}", e.getMessage());
        }
    }

    public void removeStation(Long id) {
        EsSearchService es = esProvider.getIfAvailable();
        if (es == null) return;
        try {
            es.deleteStation(id);
        } catch (Exception e) {
            log.warn("ES 站点索引删除失败（已忽略）: {}", e.getMessage());
        }
    }

    public void upsertTrain(Train train) {
        EsSearchService es = esProvider.getIfAvailable();
        if (es == null) return;
        try {
            es.indexTrain(train);
        } catch (Exception e) {
            log.warn("ES 车次索引同步失败（已忽略）: {}", e.getMessage());
        }
    }

    public void removeTrain(Long id) {
        EsSearchService es = esProvider.getIfAvailable();
        if (es == null) return;
        try {
            es.deleteTrain(id);
        } catch (Exception e) {
            log.warn("ES 车次索引删除失败（已忽略）: {}", e.getMessage());
        }
    }

    /** 供管理端手动重建索引；未启用 ES 时返回 0。 */
    public int reindexAll() {
        EsSearchService es = esProvider.getIfAvailable();
        if (es == null) return 0;
        return es.reindexAll();
    }
}
