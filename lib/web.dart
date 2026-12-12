// ignore_for_file: deprecated_member_use
import 'dart:html' as html;
import 'dart:convert';
import 'dart:typed_data';

void listen(void Function(Uri) go) {
  go(Uri.base);
  html.window.onPopState.listen((_)=>go(Uri.base));
}
void route(String path,bool replace){
  final history=html.window.history;
  if(replace){history.replaceState(null,'',path);}else{history.pushState(null,'',path);}
}
Future<Map> request(String path,[Map? body]) async {
  final r=html.HttpRequest();
  r.open(body==null?'GET':'POST','/api/$path');
  r.setRequestHeader('Content-Type','application/json');
  final end=r.onLoadEnd.first;
  r.send(body==null?null:jsonEncode(body));
  await end;
  return jsonDecode(r.responseText??'');
}
Future<void> save(String name,Uint8List bytes) async {
  final url=html.Url.createObjectUrlFromBlob(html.Blob([bytes]));
  html.AnchorElement(href:url)..download=name..click();
  await Future.delayed(const Duration(seconds:2));
  html.Url.revokeObjectUrl(url);
}
