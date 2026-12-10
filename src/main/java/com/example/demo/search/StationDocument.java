package com.example.demo.search;

import com.example.demo.entity.Station;
import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.elasticsearch.annotations.Document;
import org.springframework.data.elasticsearch.annotations.Field;
import org.springframework.data.elasticsearch.annotations.FieldType;

/** 站点搜索文档：从 MySQL station 表同步，供 ES 全文检索。 */
@Data
@Document(indexName = "railway_station")
public class StationDocument {

    @Id
    private String id;

    @Field(type = FieldType.Text, analyzer = "standard")
    private String name;

    @Field(type = FieldType.Text, analyzer = "standard")
    private String city;

    @Field(type = FieldType.Keyword)
    private String code;

    public static StationDocument from(Station station) {
        StationDocument doc = new StationDocument();
        doc.setId(String.valueOf(station.getId()));
        doc.setName(station.getName());
        doc.setCity(station.getCity());
        doc.setCode(station.getCode());
        return doc;
    }
}
