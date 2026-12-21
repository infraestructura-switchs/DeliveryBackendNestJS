export const COVERAGE_QUERIES = {
  areas: `SELECT CAST(a.id AS CHAR) id, a.name, a.dcharge, CAST(a.city_id AS CHAR) city_id,
    c.city_name, a.status FROM area_db a LEFT JOIN city c ON c.city_id=a.city_id ORDER BY a.id`,
  neighborhoods: `SELECT CAST(r.rate_neighborhood_id AS CHAR) id, r.base_value, r.additional,
    DATE_FORMAT(r.start_date,'%Y-%m-%d') start_date, DATE_FORMAT(r.end_date,'%Y-%m-%d') end_date,
    CAST(r.neighborhood_id AS CHAR) target_id, n.description target_name, r.status
    FROM rate_neighborhood r LEFT JOIN neighborhood n ON n.neighborhood_id=r.neighborhood_id
    ORDER BY r.rate_neighborhood_id`,
  destinations: `SELECT CAST(r.rate_destination_id AS CHAR) id, r.base_value, r.additional,
    DATE_FORMAT(r.start_date,'%Y-%m-%d') start_date, DATE_FORMAT(r.end_date,'%Y-%m-%d') end_date,
    CAST(r.destination_id AS CHAR) target_id, n.description target_name, r.status
    FROM rate_destination r LEFT JOIN destination n ON n.destination_id=r.destination_id
    ORDER BY r.rate_destination_id`,
  neighborhoodOptions: `SELECT CAST(neighborhood_id AS CHAR) id, description name FROM neighborhood ORDER BY description`,
  destinationOptions: `SELECT CAST(destination_id AS CHAR) id, description name FROM destination ORDER BY description`,
} as const;
