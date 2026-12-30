/// Whether somebody has typed the word we asked for. Small letters count, and letters
/// without their dots: "sil", "SIL", "loschen".
bool isTheWord(String typed, String word) => _plain(typed) == _plain(word);

String _plain(String text) => text
    .trim()
    .toLowerCase()
    // What is left of "İ" in small letters.
    .replaceAll('\u0307', '')
    .replaceAll('ı', 'i')
    .replaceAll('ö', 'o');
