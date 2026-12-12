import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/services.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

void route(String path,bool replace){}
void listen(void Function(Uri) go) async {
  go(Uri.parse('/'));
  const channel=MethodChannel('wishlist/import');
  void accept(String? text){
    if(text==null)return;
    final u=Uri.tryParse(text);
    go(Uri(path:'/import',queryParameters:u?.scheme=='yearroundwishlist'&&u?.host=='import'?u!.queryParameters:{'text':text}));
  }
  channel.setMethodCallHandler((call)async=>accept(call.arguments as String?));
  try{accept(await channel.invokeMethod<String>('initial'));}on MissingPluginException{return;}
}
Future<void> save(String name,Uint8List bytes) async {
  await FilePicker.platform.saveFile(fileName:name,bytes:bytes);
}
const storage=FlutterSecureStorage(aOptions:AndroidOptions(encryptedSharedPreferences:true));
Future<Map> request(String path,[Map? body]) async {
  const origin=String.fromEnvironment('WISHLIST_ORIGIN');
  final uri=Uri.parse('$origin/api/$path');
  if(uri.scheme!='https'||uri.origin!=origin||!uri.path.startsWith('/api/'))throw Exception('Configure HTTPS origin');
  final key=base64Url.encode(utf8.encode(origin));
  final Map jar=jsonDecode(await storage.read(key:key)??'{}');
  final now=DateTime.now().millisecondsSinceEpoch;
  final client=HttpClient();
  try{
    final r=await client.openUrl(body==null?'GET':'POST',uri);
    r.followRedirects=false;
    r.headers.set('Origin',origin);
    r.headers.set('X-Native','1');
    jar.removeWhere((k,v)=>v['until']<=now);
    jar.forEach((k,v){
      final p=v['path'];
      if(p=='/'||uri.path==p||uri.path.startsWith('$p/'))r.cookies.add(Cookie(v['name'],v['value']));
    });
    if(body!=null){r.headers.contentType=ContentType.json;r.write(jsonEncode(body));}
    final response=await r.close();
    for(final c in response.cookies){
      if(!c.secure||c.domain!=null||c.path==null)continue;
      jar['${c.name}${c.path}']={'name':c.name,'value':c.value,'path':c.path,'until':c.maxAge==null?c.expires?.millisecondsSinceEpoch??now:now+c.maxAge!*1000};
    }
    if(response.cookies.isNotEmpty)await storage.write(key:key,value:jsonEncode(jar));
    return jsonDecode(await utf8.decoder.bind(response).join());
  }finally{client.close();}
}
