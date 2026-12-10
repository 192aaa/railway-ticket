package com.example.demo.search;

import com.example.demo.entity.Station;
import com.example.demo.entity.Train;
import com.example.demo.repository.StationRepository;
import com.example.demo.repository.TrainRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * 搜索门面：优先 Elasticsearch（相关性排序 + 模糊），ES 未启用或异常时降级为 MySQL LIKE。
 * 这样 ES 是"加速器"而非强依赖，部署方可按需开关。
 */
@Service
public class SearchService {

    private static final Logger log = LoggerFactory.getLogger(SearchService.class);
    private static final int MAX_RESULTS = 50;

    private final StationRepository stationRepository;
    private final TrainRepository trainRepository;
    private final ObjectProvider<EsSearchService> esProvider;
    private final boolean esEnabled;

    public SearchService(StationRepository stationRepository,
                         TrainRepository trainRepository,
                         ObjectProvider<EsSearchService> esProvider,
                         @Value("${app.search.es.enabled:false}") boolean esEnabled) {
        this.stationRepository = stationRepository;
        this.trainRepository = trainRepository;
        this.esProvider = esProvider;
        this.esEnabled = esEnabled;
    }

    /** 搜索站点：ES 优先，失败降级 LIKE。 */
    @Cacheable(value = "stations", key = "'search:' + (#keyword == null ? '' : #keyword)")
    public List<Station> searchStations(String keyword) {
        if (keyword == null || keyword.isBlank()) {
            return stationRepository.findAll();
        }
        if (esEnabled) {
            try {
                EsSearchService es = esProvider.getIfAvailable();
                if (es != null) {
                    List<Long> ids = es.searchStationIds(keyword, MAX_RESULTS);
                    return hydrate(ids, stationRepository.findAllById(ids), Station::getId);
                }
            } catch (Exception e) {
                log.warn("ES 站点搜索失败，降级 MySQL LIKE: {}", e.getMessage());
            }
        }
        return stationRepository.findByNameContainingOrCityContaining(keyword, keyword);
    }

    /** 搜索车次：ES 优先，失败降级 LIKE。 */
    @Cacheable(value = "trains", key = "'search:' + (#keyword == null ? '' : #keyword)")
    public List<Train> searchTrains(String keyword) {
        if (keyword == null || keyword.isBlank()) {
            return trainRepository.findAll();
        }
        if (esEnabled) {
            try {
                EsSearchService es = esProvider.getIfAvailable();
                if (es != null) {
                    List<Long> ids = es.searchTrainIds(keyword, MAX_RESULTS);
                    return hydrate(ids, trainRepository.findAllById(ids), Train::getId);
                }
            } catch (Exception e) {
                log.warn("ES 车次搜索失败，降级 MySQL LIKE: {}", e.getMessage());
            }
        }
        return trainRepository.findByTrainNumberContaining(keyword);
    }

    private static <T, ID> List<T> hydrate(List<ID> order, List<T> found, Function<T, ID> idExtractor) {
        Map<ID, T> byId = new LinkedHashMap<>();
        found.forEach(item -> byId.put(idExtractor.apply(item), item));
        List<T> result = new ArrayList<>();
        for (ID id : order) {
            T item = byId.get(id);
            if (item != null) {
                result.add(item);
            }
        }
        // ES 命中但 DB 已删的补查兜底由调用方 LIKE 路径覆盖；这里保留有效命中
        return result;
    }
}
