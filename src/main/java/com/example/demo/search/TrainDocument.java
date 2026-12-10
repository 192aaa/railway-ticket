package com.example.demo.search;

import com.example.demo.entity.Station;
import com.example.demo.entity.Train;
import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.elasticsearch.annotations.Document;
import org.springframework.data.elasticsearch.annotations.Field;
import org.springframework.data.elasticsearch.annotations.FieldType;

import java.util.function.Function;

/** 车次搜索文档：从 MySQL train 表同步，站名冗余进文档以支持按站名搜索。 */
@Data
@Document(indexName = "railway_train")
public class TrainDocument {

    @Id
    private String id;

    @Field(type = FieldType.Text, analyzer = "standard")
    private String trainNumber;

    @Field(type = FieldType.Keyword)
    private String trainType;

    @Field(type = FieldType.Text, analyzer = "standard")
    private String fromStationName;

    @Field(type = FieldType.Text, analyzer = "standard")
    private String toStationName;

    public static TrainDocument from(Train train, Function<Long, Station> stationLookup) {
        TrainDocument doc = new TrainDocument();
        doc.setId(String.valueOf(train.getId()));
        doc.setTrainNumber(train.getTrainNumber());
        doc.setTrainType(train.getTrainType());
        Station from = stationLookup.apply(train.getFromStationId());
        Station to = stationLookup.apply(train.getToStationId());
        doc.setFromStationName(from == null ? "" : from.getName());
        doc.setToStationName(to == null ? "" : to.getName());
        return doc;
    }
}
