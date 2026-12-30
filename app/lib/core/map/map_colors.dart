import 'package:fambrella/core/map/map_items.dart';
import 'package:fambrella/core/theme/fb_colors.dart';
import 'package:flutter/painting.dart';

/// The colours of the map service, for what is drawn before the map is there and for
/// the drawn map. Keep in step with `tiles/src/style/palette.ts`.
enum MapColors {
  light(
    land: Color(0xFFF1F3F7),
    green: Color(0xFFE3EBE7),
    water: Color(0xFFD3DFEE),
    road: Color(0xFFFFFFFF),
    roadEdge: Color(0xFFDFE4ED),
    label: Color(0xFF5B6680),
    halo: Color(0xFFF6F7FA),
  ),
  dark(
    land: Color(0xFF121B2D),
    green: Color(0xFF14251F),
    water: Color(0xFF0A1120),
    road: Color(0xFF27344F),
    roadEdge: Color(0xFF121B2D),
    label: Color(0xFFA3ADC4),
    halo: Color(0xFF0F1727),
  );

  const MapColors({
    required this.land,
    required this.green,
    required this.water,
    required this.road,
    required this.roadEdge,
    required this.label,
    required this.halo,
  });

  static MapColors of(FbColors colors) => colors.isDark ? dark : light;

  final Color land;
  final Color green;
  final Color water;
  final Color road;
  final Color roadEdge;
  final Color label;
  final Color halo;
}

Color mapTone(FbColors colors, MapTone tone) => switch (tone) {
  MapTone.ink => colors.ink,
  MapTone.soft => colors.inkSoft,
  MapTone.rain => colors.rain,
  MapTone.sos => colors.sos,
};
