import 'package:moodsync_mobile/data/mood_constants.dart';
  test('mood constants include five moods', () {
    expect(MoodConstants.moods.length, 5);
    expect(MoodConstants.emoji['HAPPY'], '😊');