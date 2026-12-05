import com.onthegomap.planetiler.VectorTile;
import com.onthegomap.planetiler.config.Arguments;
import com.onthegomap.planetiler.custommap.ConfiguredProfile;
import com.onthegomap.planetiler.custommap.Contexts;
import com.onthegomap.planetiler.custommap.configschema.SchemaConfig;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.locationtech.jts.geom.LineSegment;
import org.locationtech.jts.io.WKTReader;

// Run through scripts/test-tiles.mjs with the same Planetiler jar as the tile build.
class TransportationDirectionTest {
  public static void main(String[] args) throws Exception {
    var schema = SchemaConfig.load(Path.of(args[0]));
    var context = Contexts.buildRootContext(Arguments.of().silence(), schema.args());
    var profile = new ConfiguredProfile(schema, context);
    var reader = new WKTReader();
    int checked = 0;
    for (var sides : List.of(
      Map.of("bike_right", "lane"),
      Map.of("bike_left", "track"),
      Map.of("bike_right", "shoulder"),
      Map.of("bike_left", "track", "bike_right", "lane"),
      Map.of("bike_left", "shared", "bike_right", "lane")
    )) {
      for (var lines : List.of(
        // Converging, diverging, and consistently directed adjoining OSM ways.
        List.of("LINESTRING (10 10, 20 10)", "LINESTRING (30 10, 20 10)"),
        List.of("LINESTRING (20 10, 10 10)", "LINESTRING (20 10, 30 10)"),
        List.of("LINESTRING (10 10, 20 10)", "LINESTRING (20 10, 30 10)")
      )) {
        for (int zoom = 10; zoom <= 14; zoom++) {
          var attrs = new HashMap<String, Object>(sides);
          attrs.put("class", "secondary");
          if (zoom >= 12) attrs.put("name", "Example Street");
          attrs.put("bike_lane", sides.containsValue("track") ? "track"
            : sides.containsValue("lane") ? "lane" : "shared");
          var input = new ArrayList<VectorTile.Feature>();
          for (int i = 0; i < lines.size(); i++) {
            input.add(new VectorTile.Feature("transportation", i + 1,
              VectorTile.encodeGeometry(reader.read(lines.get(i))), new HashMap<>(attrs)));
          }
          var output = profile.postProcessLayerFeatures("transportation", zoom, new ArrayList<>(input));
          for (var original : input) assertDirectionPreserved(original, output, zoom);
          checked++;
        }
      }
    }
    System.out.println(checked + " transportation direction checks passed");
  }

  private static void assertDirectionPreserved(VectorTile.Feature original,
    List<VectorTile.Feature> output, int zoom) throws Exception {
    var points = original.geometry().decode().getCoordinates();
    var expected = new LineSegment(points[0], points[1]);
    boolean found = false;
    for (var result : output) {
      var geometry = result.geometry().decode();
      for (int part = 0; part < geometry.getNumGeometries(); part++) {
        var coords = geometry.getGeometryN(part).getCoordinates();
        for (int i = 1; i < coords.length; i++) {
          var segment = new LineSegment(coords[i - 1], coords[i]);
          if (segment.distance(expected.midPoint()) > 0.001) continue;
          found = true;
          // A positive dot product means both segments point in the same direction.
          double dot = (segment.p1.x - segment.p0.x) * (expected.p1.x - expected.p0.x)
            + (segment.p1.y - segment.p0.y) * (expected.p1.y - expected.p0.y);
          if (dot <= 0 || !result.tags().equals(original.tags())) {
            throw new AssertionError("Reversed road or changed side attributes at z" + zoom
              + ": " + original + " -> " + geometry + " " + result.tags());
          }
        }
      }
    }
    if (!found) throw new AssertionError("Road segment disappeared at z" + zoom + ": " + original);
  }
}
