import 'dart:math' as math;

import 'package:fambrella/core/theme/fb_colors.dart';
import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';

/// How much [front] stands out on [back], as WCAG counts it: 1 is nothing, 21 is black on
/// white. A front that lets the back through is seen as what comes of both.
double _contrast(Color front, Color back) {
  final a = Color.alphaBlend(front, back).computeLuminance();
  final b = back.computeLuminance();
  return (math.max(a, b) + 0.05) / (math.min(a, b) + 0.05);
}

void main() {
  test('black on white is 21, a colour on itself 1', () {
    const black = Color(0xFF000000);
    const white = Color(0xFFFFFFFF);
    expect(_contrast(black, white), closeTo(21, 0.01));
    expect(_contrast(white, white), closeTo(1, 0.01));
    expect(_contrast(black.withValues(alpha: 0), white), closeTo(1, 0.01));
  });

  for (final (name, c) in [
    ('light', FbColors.light),
    ('dark', FbColors.dark),
  ]) {
    group(name, () {
      final surfaces = {'ground': c.ground, 'card': c.card};
      final words = {
        for (final MapEntry(key: on, value: back) in surfaces.entries) ...{
          'ink on $on': (c.ink, back),
          'inkSoft on $on': (c.inkSoft, back),
          'rain on $on': (c.rain, back),
          'sosText on $on': (c.sosText, back),
          'safe on $on': (c.safe, back),
          'warn on $on': (c.warn, back),
        },
        'onAction on action': (c.onAction, c.action),
        'onCanopy on canopy': (c.onCanopy, c.canopy),
        'onSos on sos': (c.onSos, c.sos),
        'onSun on sun': (c.onSun, c.sun),
        'ink on rainSoft': (c.ink, c.rainSoft),
        'ink on sosSoft': (c.ink, c.sosSoft),
        'sosText on sosSoft': (c.sosText, c.sosSoft),
        'ink on safeSoft': (c.ink, c.safeSoft),
        'safe on safeSoft': (c.safe, c.safeSoft),
        'ink on warnSoft': (c.ink, c.warnSoft),
        'warn on warnSoft': (c.warn, c.warnSoft),
        'ink on sunSoft': (c.ink, c.sunSoft),
        'warnOnCanopy on canopy': (FbColors.warnOnCanopy, c.canopy),
        'safeOnCanopy on canopy': (FbColors.safeOnCanopy, c.canopy),
        for (final (i, tint) in FbColors.tints.indexed)
          'a letter on tint $i': (FbColors.inkOnTint, tint),
      };
      for (final MapEntry(key: pair, value: (front, back)) in words.entries) {
        test('$pair can be read', () {
          expect(_contrast(front, back), greaterThanOrEqualTo(4.5));
        });
      }

      // What is not a word needs 3 to 1.
      for (final MapEntry(key: on, value: back) in surfaces.entries) {
        test('an empty ring on $on can be seen', () {
          expect(_contrast(c.ring, back), greaterThanOrEqualTo(3));
        });
      }
    });
  }
}
