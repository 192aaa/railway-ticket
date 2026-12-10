package com.example.demo.search;

import com.example.demo.entity.Station;
import com.example.demo.entity.Train;
import com.example.demo.repository.StationRepository;
import com.example.demo.repository.TrainRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SearchServiceTest {

    @Mock private StationRepository stationRepository;
    @Mock private TrainRepository trainRepository;

    private EsSearchService es;
    private ObjectProvider<EsSearchService> esProvider;
    private SearchService searchService;

    @BeforeEach
    void setUp() {
        es = mock(EsSearchService.class);
        esProvider = mock(ObjectProvider.class);
        org.mockito.Mockito.lenient().when(esProvider.getIfAvailable()).thenReturn(es);
    }

    private SearchService service(boolean esEnabled) {
        return new SearchService(stationRepository, trainRepository, esProvider, esEnabled);
    }

    private static Station station(Long id, String name, String city) {
        Station s = new Station();
        s.setId(id);
        s.setName(name);
        s.setCity(city);
        return s;
    }

    @Test
    void esDisabledFallsBackToLike() {
        when(stationRepository.findByNameContainingOrCityContaining("京", "京"))
                .thenReturn(List.of(station(1L, "北京", "北京")));

        List<Station> result = service(false).searchStations("京");

        assertThat(result).extracting(Station::getName).containsExactly("北京");
    }

    @Test
    void esEnabledUsesRelevanceOrder() {
        Station bj = station(1L, "北京", "北京");
        Station nj = station(2L, "南京", "江苏");
        when(es.searchStationIds("京", 50)).thenReturn(List.of(2L, 1L));
        when(stationRepository.findAllById(List.of(2L, 1L))).thenReturn(List.of(nj, bj));

        List<Station> result = service(true).searchStations("京");

        assertThat(result).extracting(Station::getId).containsExactly(2L, 1L);
    }

    @Test
    void esFailureFallsBackToLike() {
        when(es.searchStationIds(anyString(), anyInt())).thenThrow(new RuntimeException("ES down"));
        when(stationRepository.findByNameContainingOrCityContaining("京", "京"))
                .thenReturn(List.of(station(1L, "北京", "北京")));

        List<Station> result = service(true).searchStations("京");

        assertThat(result).extracting(Station::getName).containsExactly("北京");
    }

    @Test
    void esTrainSearchUsesRelevanceOrder() {
        Train t1 = new Train(); t1.setId(1L); t1.setTrainNumber("G1");
        Train t2 = new Train(); t2.setId(2L); t2.setTrainNumber("G2");
        when(es.searchTrainIds("G", 50)).thenReturn(List.of(2L, 1L));
        when(trainRepository.findAllById(List.of(2L, 1L))).thenReturn(List.of(t2, t1));

        List<Train> result = service(true).searchTrains("G");

        assertThat(result).extracting(Train::getId).containsExactly(2L, 1L);
    }

    @Test
    void blankKeywordReturnsAll() {
        when(stationRepository.findAll()).thenReturn(List.of(station(1L, "北京", "北京")));

        assertThat(service(false).searchStations("")).hasSize(1);
    }
}
