import '../../support/app.dart';

void main() {
  shotGroup('chat');
  shotScreen('chat', 'conversations', Links.messages);
  shotScreen('chat', 'conversation', Links.chat('1'));
}
