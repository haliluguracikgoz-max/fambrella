import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';

import 'fake_server.dart';

/// Puts a [FakeServer] behind a real address on this computer, so that a test goes
/// through everything the phone goes through: sockets, headers, files, broken lines.
class Wire {
  Wire._(this.server, this._http);

  static Future<Wire> open(FakeServer server) async {
    // The test tools answer every call with 400 instead of letting it out.
    HttpOverrides.global = null;
    final http = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    final wire = Wire._(server, http);
    http.listen(wire._handle, onError: (_) {});
    return wire;
  }

  final FakeServer server;
  HttpServer _http;
  late final int _port = _http.port;
  final _live = <WebSocket>[];

  /// The files that arrived, as they were on the phone.
  final files = <Uint8List>[];

  Uri get address => Uri.parse('http://127.0.0.1:$_port');

  /// Nothing answers at the address any more, and whoever was connected is cut off.
  Future<void> cut() async {
    for (final socket in _live) {
      unawaited(socket.close());
    }
    _live.clear();
    await _http.close(force: true);
  }

  Future<void> restore() async {
    _http = await HttpServer.bind(InternetAddress.loopbackIPv4, _port);
    _http.listen(_handle, onError: (_) {});
  }

  Future<void> _handle(HttpRequest request) async {
    try {
      if (request.uri.path == '/v1/ws') return await _connect(request);
      final sent = await request.fold(
        BytesBuilder(),
        (all, part) => all..add(part),
      );
      final answer = await server.fetch(
        RequestOptions(
          method: request.method,
          baseUrl: '$address',
          path: '${request.uri}',
          headers: {'Authorization': request.headers.value('authorization')},
          data: _dataOf(request.headers.contentType, sent.takeBytes()),
        ),
        null,
        null,
      );
      request.response.statusCode = answer.statusCode;
      answer.headers.forEach((name, values) {
        for (final value in values) {
          request.response.headers.set(name, value);
        }
      });
      await request.response.addStream(answer.stream);
      await request.response.close();
    } on Object {
      // Cut off in the middle.
      await request.response.close().catchError((_) {});
    }
  }

  Object? _dataOf(ContentType? type, Uint8List bytes) {
    if (bytes.isEmpty) return null;
    if (type?.mimeType == 'application/json')
      return jsonDecode(utf8.decode(bytes));
    if (type?.mimeType != 'multipart/form-data') {
      throw StateError('Nobody understands $type');
    }
    final file = _fileIn(bytes, type!.parameters['boundary']!);
    files.add(file);
    return FormData.fromMap({'file': MultipartFile.fromBytes(file)});
  }

  /// The one file of the form: after its headers and an empty line, until the next
  /// boundary.
  static Uint8List _fileIn(Uint8List form, String boundary) {
    // One letter for each byte, so that places in the text are places in the file.
    final text = latin1.decode(form);
    final start = text.indexOf('\r\n\r\n', text.indexOf('filename=')) + 4;
    return Uint8List.sublistView(
      form,
      start,
      text.indexOf('\r\n--$boundary', start),
    );
  }

  Future<void> _connect(HttpRequest request) async {
    final socket = await WebSocketTransformer.upgrade(request);
    _live.add(socket);
    final inside = server.open(request.uri);
    inside.stream.listen(socket.add, onDone: socket.close);
    socket.listen(inside.sink.add);
  }
}
