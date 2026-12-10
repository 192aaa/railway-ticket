package com.example.demo.search;

import com.example.demo.entity.Station;
import com.example.demo.entity.Train;
import com.example.demo.repository.StationRepository;
import com.example.demo.repository.TrainRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.elasticsearch.client.elc.NativeQuery;
import org.springframework.data.elasticsearch.core.ElasticsearchOperations;
import org.springframework.data.elasticsearch.core.IndexOperations;
import org.springframework.data.elasticsearch.core.SearchHit;
import org.springframework.data.elasticsearch.core.SearchHits;
import org.springframework.data.elasticsearch.core.query.IndexQuery;
import org.springframework.data.elasticsearch.core.query.IndexQueryBuilder;
import org.springframework.data.elasticsearch.core.mapping.IndexCoordinates;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.function.Function;

/**
 * Elasticsearch 搜索与索引同步。仅在 app.search.es.enabled=true 时注册。
 * 所有 ES 调用对上层 SearchService 暴露为"可用/不可用"，失败由上层降级。
 */
@Service
@ConditionalOnProperty(name = "app.search.es.enabled", havingValue = "true")
public class EsSearchService {

    private static final Logger log = LoggerFactory.getLogger(EsSearchService.class);
    private static final IndexCoordinates STATION_INDEX = IndexCoordinates.of("railway_station");
    private static final IndexCoordinates TRAIN_INDEX = IndexCoordinates.of("railway_train");

    private final ElasticsearchOperations operations;
    private final StationRepository stationRepository;
    private final TrainRepository trainRepository;

    public EsSearchService(ElasticsearchOperations operations,
                           StationRepository stationRepository,
                           TrainRepository trainRepository) {
        this.operations = operations;
        this.stationRepository = stationRepository;
        this.trainRepository = trainRepository;
    }

    /** 若索引不存在则按文档注解创建映射。 */
    public void ensureIndices() {
        IndexOperations stationOps = operations.indexOps(StationDocument.class);
        if (!stationOps.exists()) {
            stationOps.create();
            stationOps.putMapping();
        }
        IndexOperations trainOps = operations.indexOps(TrainDocument.class);
        if (!trainOps.exists()) {
            trainOps.create();
            trainOps.putMapping();
        }
    }

    /** 全量重建索引：清空后从 MySQL 灌入。 */
    public int reindexAll() {
        ensureIndices();
        operations.indexOps(StationDocument.class).delete();
        operations.indexOps(TrainDocument.class).delete();
        ensureIndices();

        List<Station> stations = stationRepository.findAll();
        List<IndexQuery> stationDocs = stations.stream()
                .map(s -> new IndexQueryBuilder().withObject(StationDocument.from(s)).build())
                .toList();
        operations.bulkIndex(stationDocs, STATION_INDEX);

        Function<Long, Station> lookup = id -> stationRepository.findById(id).orElse(null);
        List<Train> trains = trainRepository.findAll();
        List<IndexQuery> trainDocs = trains.stream()
                .map(t -> new IndexQueryBuilder().withObject(TrainDocument.from(t, lookup)).build())
                .toList();
        operations.bulkIndex(trainDocs, TRAIN_INDEX);

        log.info("ES 全量索引完成: stations={}, trains={}", stationDocs.size(), trainDocs.size());
        return stationDocs.size() + trainDocs.size();
    }

    public void indexStation(Station station) {
        operations.save(StationDocument.from(station), STATION_INDEX);
    }

    public void deleteStation(Long id) {
        operations.delete(String.valueOf(id), STATION_INDEX);
    }

    public void indexTrain(Train train) {
        Function<Long, Station> lookup = sid -> stationRepository.findById(sid).orElse(null);
        operations.save(TrainDocument.from(train, lookup), TRAIN_INDEX);
    }

    public void deleteTrain(Long id) {
        operations.delete(String.valueOf(id), TRAIN_INDEX);
    }

    /** 按关键字搜索站点，返回命中的数据库 ID（按相关性排序）。 */
    public List<Long> searchStationIds(String keyword, int size) {
        String queryJson = """
                {
                  "size": %d,
                  "query": {
                    "multi_match": {
                      "query": %s,
                      "fields": ["name^3", "city^2", "code"],
                      "fuzziness": "AUTO"
                    }
                  }
                }
                """.formatted(size, toJsonString(keyword));
        NativeQuery query = NativeQuery.builder()
                .withQuery(q -> q.wrapper(w -> w.query(queryJson)))
                .withMaxResults(size)
                .build();
        SearchHits<StationDocument> hits = operations.search(query, StationDocument.class, STATION_INDEX);
        return hits.getSearchHits().stream()
                .map(SearchHit::getContent)
                .map(doc -> Long.valueOf(doc.getId()))
                .toList();
    }

    /** 按关键字搜索车次，返回命中的数据库 ID（按相关性排序）。 */
    public List<Long> searchTrainIds(String keyword, int size) {
        String queryJson = """
                {
                  "size": %d,
                  "query": {
                    "multi_match": {
                      "query": %s,
                      "fields": ["trainNumber^4", "fromStationName^2", "toStationName^2", "trainType"],
                      "fuzziness": "AUTO"
                    }
                  }
                }
                """.formatted(size, toJsonString(keyword));
        NativeQuery query = NativeQuery.builder()
                .withQuery(q -> q.wrapper(w -> w.query(queryJson)))
                .withMaxResults(size)
                .build();
        SearchHits<TrainDocument> hits = operations.search(query, TrainDocument.class, TRAIN_INDEX);
        return hits.getSearchHits().stream()
                .map(SearchHit::getContent)
                .map(doc -> Long.valueOf(doc.getId()))
                .toList();
    }

    /** 简单 JSON 字符串转义，避免关键字中的引号/反斜杠破坏 DSL。 */
    private static String toJsonString(String value) {
        return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }
}
