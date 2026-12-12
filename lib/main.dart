import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:file_picker/file_picker.dart';
import 'package:url_launcher/url_launcher.dart';
import 'web.dart' if (dart.library.io) 'native.dart' as platform;
import 'code.dart';

const brand='Year-Round Wishlist',green=Color(0xff164a3c);
const menu={'/':'My lists','/import':'Paste link','/search':'Retailer search','/settings':'Owner settings','/privacy':'Privacy'};
const privacy='Anonymous lists, links and notes stay until deleted. Anyone with a live link can read notes. First-party cookies or secure native storage keep owner access for 180 days and guest access for two days. The server stores credential digests and limits abuse with short-lived network hashes. Reservations last 24 hours. Review may contact the retailer and load its image. Searches send your terms to the chosen retailer. External shops apply their own privacy policies. Some links earn commission. Delete your data in Owner settings.';
void main()=>runApp(MaterialApp(title:brand,debugShowCheckedModeBanner:false,theme:ThemeData(
 colorScheme:ColorScheme.fromSeed(seedColor:green).copyWith(primary:green,surface:const Color(0xfff6f4ec),error:const Color(0xff882e31)),
 cardColor:const Color(0xfffffefa),inputDecorationTheme:const InputDecorationTheme(filled:true,fillColor:Colors.white,border:OutlineInputBorder())
),home:const Wishlist()));

class Wishlist extends StatefulWidget{
 final Future<Map> Function(String,Map?)? transport;
 const Wishlist({super.key,this.transport});
 @override
 State<Wishlist> createState()=>_WishlistState();
}
class _WishlistState extends State<Wishlist>{
 String path='/',token='',provider='bol',failure='',target='';
 bool busy=false,reveal=false;
 int generation=0;
 Map? data,review,edit;
 List? results;
 final name=TextEditingController(),note=TextEditingController(),link=TextEditingController(),title=TextEditingController(),query=TextEditingController(),code=TextEditingController();
 String get id=>path.split('/').last;
 bool get guest=>path.startsWith('/s/');
 bool get ownerList=>path.startsWith('/list/');
 String get endpoint=>guest?'shared/$id':ownerList?'lists/$id':'lists';
 @override
 void initState(){
   super.initState();
   if(widget.transport!=null){reload();return;}
   platform.listen((uri){
     final p=uri.queryParameters;
     final shared=RegExp(r'https://[^\s]+').firstMatch(p['text']??'')?.group(0)?.replaceFirst(RegExp(r'[.,;:!?)\]}]+$'),'');
     token=uri.fragment;
     go(uri.path,url:p['url']??shared??'',replace:true);
   });
 }
 Future<Map> api(String p,[Map? b])async{
   final v=await (widget.transport??platform.request)(p,b);
   if(v['error']!=null)throw v['error'];
   return v;
 }
 void go(String p,{String url='',String dest='',Map? gift,bool replace=false}){
   path=p;if(widget.transport==null)platform.route(p,replace);
   reveal=false;review=null;edit=gift;results=null;target=dest;
   link.text=gift?['url']??url;name.text=gift?['name']??'';note.text=gift?['note']??'';title.text='My wishlist';code.clear();
   if(p!='/transfer')token='';
   reload();
 }
 Future<void> reload()async{
   final n=++generation;
   setState((){data=null;failure='';});
   try{
     final v=guest||ownerList||['/','/import','/settings'].contains(path)?await api(endpoint+(reveal?'?reveal=1':'')):<String,dynamic>{};
     if(n!=generation||!mounted)return;
     if(path=='/import'&&target==''&&v['lists'].isNotEmpty){
       target=v['lists'].reduce((a,b)=>a['used']>=b['used']?a:b)['id'];
     }
     setState(()=>data=v);
   }catch(e){if(n==generation&&mounted)setState(()=>failure=message(e));}
 }
 String message(Object e)=>e is String?e:'Unavailable. Check your connection and retry.';
 Future<void> act(Function f)async{
   if(busy)return;
   setState(()=>busy=true);
   try{await f();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(message(e))));}
   finally{if(mounted)setState(()=>busy=false);}
 }
 Widget button(String label,Function? f,[bool primary=false]){
   final action=busy||f==null?null:()=>act(f);
   return primary?FilledButton(onPressed:action,child:Text(label)):OutlinedButton(onPressed:action,child:Text(label));
 }
 Widget actions(List<Widget> children)=>Wrap(spacing:8,runSpacing:6,children:children);
 Widget stack(List<Widget> children)=>Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[for(final w in children)Padding(padding:const EdgeInsets.only(bottom:12),child:w)]);
 Widget card(List<Widget> children)=>Card(color:const Color(0xfffffefa),elevation:0,child:Padding(padding:const EdgeInsets.all(18),child:stack(children)));
 Widget heading(String text,[bool sub=false])=>Semantics(header:true,child:Text(text,style:sub?Theme.of(context).textTheme.titleLarge:Theme.of(context).textTheme.headlineMedium));
 Widget field(String label,TextEditingController c,[int max=120])=>TextField(controller:c,maxLength:max,maxLines:max==1000?4:1,decoration:InputDecoration(labelText:label));
 Future<bool> dialog(String label,List<Widget> content,[String ok='Done'])async=>await showDialog<bool>(context:context,builder:(ctx)=>AlertDialog(scrollable:true,title:Text(label),content:SizedBox(width:460,child:stack(content)),actions:[
 if(ok!='Done')TextButton(onPressed:()=>Navigator.pop(ctx,false),child:const Text('Cancel')),
 FilledButton(onPressed:()=>Navigator.pop(ctx,true),child:Text(ok))
 ]))??false;
 Future<bool> confirm(String label,[String info='This cannot be undone.'])=>dialog(label,[Text(info)],label);
 Future<void> create([bool rename=false])async{
   final c=TextEditingController(text:rename?data!['title']:'');
   if(await dialog(rename?'Rename':'Create list',[field('List title',c)],rename?'Save':'Create list')){
     final v=await api(rename?endpoint:'lists',{'title':c.text});
     go(rename?path:'/list/${v["id"]}');
   }
 }
 Future<void> download(String filename,String value)=>platform.save(filename,Uint8List.fromList(utf8.encode(value)));
 Future<void> backup()async{
   if(await confirm('Download backup','The file contains private notes and bought status.')){
     await download('wishlist-backup-v1.json',jsonEncode(await api('backup'+(ownerList?'?list=$id':''))));
   }
 }
 Future<void> restore()async{
   final f=(await FilePicker.platform.pickFiles(type:FileType.custom,allowedExtensions:['json'],withData:true))?.files.single;
   if(f==null)return;
   if(f.size>2097152)throw 'Choose a JSON file up to 2 MiB.';
   final b=jsonDecode(utf8.decode(f.bytes!));
   if(b is! Map)throw 'Choose a wishlist backup.';
   final lists=(await api('backup/preview',b))['lists'];
   if(await dialog('Restore backup',[const Text('Copies have new links. Use recovery for original access.'),for(final l in lists)Text('${l["title"]} · ${l["count"]} gifts')],'Restore as new lists')){
     await api('backup/restore',b);go('/');
   }
 }
 Future<void> recovery(bool use)async{
   if(!use&&!await confirm('Create recovery code','This replaces any existing recovery code.'))return;
   final v=await api(use?'recovery/use':'recovery/new',use?{'code':code.text.trim()}:{});
   await dialog('Keep this code private',[SelectableText(v['code']),TextButton(onPressed:()=>download('wishlist-recovery-code.txt',v['code']),child:const Text('Download code'))]);
   go('/');
 }
 Future<void> share([bool private=false])async{
   if(private&&!await confirm('Private owner QR','Grants editing access for a new browser. Replaces any pending QR.'))return;
   final p='$endpoint/share';
   final String? url=(await api(private?'transfer/new':p,private?{}:null))['url'];
   final matrix=url==null?null:Matrix(url);
   String? choice;
   await dialog(private?'Private owner QR':'Share this wishlist',[
     Text(private?'Editing access · single use · expires in five minutes.':url==null?'Sharing disabled.':'Anyone holding this link can read the gift notes.'),
     if(url!=null)...[
       if(!private)SelectableText(url),
       Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:300),child:AspectRatio(aspectRatio:1,child:Semantics(label:'QR code',child:CustomPaint(painter:matrix!))))),
       actions([
         if(!private)TextButton(onPressed:()=>Clipboard.setData(ClipboardData(text:url)),child:const Text('Copy link')),
         TextButton(onPressed:()=>download('wishlist.svg',matrix!.svg),child:const Text('Download QR'))
       ])
     ],
     if(!private)actions([for(final a in ['rotate',if(url!=null)'revoke'])TextButton(onPressed:(){choice=a;Navigator.pop(context);},child:Text(url==null?'Create link':a=='rotate'?'Rotate link':'Revoke link'))])
   ]);
   if(choice!=null&&(url==null||await confirm('Change sharing','The old link and QR will stop working. Active reservations clear.'))){
     await api(p,{'action':choice});await share();
   }
 }
 Widget open(String label,String url)=>button(label,()async{if(!await launchUrl(Uri.parse(url),mode:LaunchMode.externalApplication))throw 'Cannot open link';});
 Widget panel(Map g,int i,int count){
   Widget change(String text,String action)=>button(text,()async{
     if(action=='remove'&&!await confirm('Remove gift'))return;
     if(action=='bought'&&!await confirm('Mark as bought',guest?'This tells others the gift is bought. Only the owner can undo it.':'This clears any reservation.'))return;
     await api('$endpoint/${guest?"":"gifts/"}${g["id"]}',{'action':action});await reload();
   });
   return card([
     heading(g['name'],true),if(g['note']!='')Text(g['note']),
     if(g['archived']==true)const Text('Archived'),
     if(g['status']!=null)Text(g['status']),
     if(g['expires']!=null)Text('Until ${DateTime.fromMillisecondsSinceEpoch(g["expires"])}'),
     if(g['commission']==true)Text(g['retailer']=='Amazon.nl'?'As an Amazon Associate I earn from qualifying purchases.':'We may earn commission.'),
     actions(guest?[
       if(g['shop']!=null)...[
         if(g['status']=='Available')change('Reserve','reserve')else change('Release','release'),
         open('Buy at ${g["retailer"]}',g['shop']),change('Mark as bought','bought')
       ]
     ]:[
       open('Open product',g['url']),button('Edit',()=>go('/import',gift:g,dest:id)),
       if(i>0)change('Move up','up'),if(i<count-1)change('Move down','down'),
       g['archived']?change('Reactivate','activate'):change('Archive','archive'),
       change('Remove','remove'),if(reveal)...[change('Mark available','reset'),change('Mark bought','bought')]
     ])
   ]);
 }
 List<Widget> editor(List lists){
   final v=review;
   if(v==null)return [
     heading(edit==null?'Paste link':'Edit gift'),
     card([field('Product link',link,2048),field('Gift name',name),field('Optional note',note,1000),
       if(lists.isEmpty)field('New list title',title)
       else if(edit==null)DropdownButtonFormField<String>(initialValue:target,isExpanded:true,decoration:const InputDecoration(labelText:'Destination'),items:[for(final l in lists)DropdownMenuItem<String>(value:l['id'],child:Text(l['title'],overflow:TextOverflow.ellipsis))],onChanged:(v)=>target=v!),
       button('Review gift',()async{
         final x=await api('import/review',{'url':link.text});
         if(name.text.trim().isEmpty)name.text=x['title']??'';
         review=x;
       },true)]),
     const Text('Android · Share a product page to the installed wishlist. On iOS use Save to Wishlist in the Share Sheet. You can always paste a full HTTPS link.')
   ];
   final allow=v['allow']&&(edit?['url']!=v['url']||edit?['allowAffiliate']!=false);
   return [heading('Review before saving'),card([
     heading(name.text.trim().isEmpty?'Edit details to enter a name':name.text,true),
     SelectableText(v['url']),Text(note.text),
     Text('List · ${target==""?title.text:lists.firstWhere((l)=>l["id"]==target)["title"]}'),
     if(!allow)const Text('Affiliate tracking removed. This gift will use a plain link.'),
     if(v['image']!=null)Image.network(v['image'],height:180,errorBuilder:(_,__,___)=>const SizedBox.shrink()),
     if(v['price']!=null)Text('Listed price · ${v["price"]}'),
     actions([button('Edit details',(){review=null;}),button('Save gift',name.text.trim().isEmpty?null:()async{
       final gift={'name':name.text,'note':note.text,'url':v['url'],'allowAffiliate':allow};
       if(target==''){target=(await api('lists',{'title':title.text,'gift':gift}))['id'];}
       else if(edit==null){await api('lists/$target/gifts',gift);}
       else{await api('lists/$target/gifts/${edit!["id"]}',{...gift,'action':'edit'});}
       go('/list/$target');
     },true)])
   ])];
 }
 List<Widget> screen(Map d){
   if(guest||ownerList){
     final List gifts=d['gifts'];
     return [heading(d['title']),
       if(guest)...[const Text('Reserve for 24 hours. Marking bought is a declaration only. Shopping opens an external site.'),actions([button('Refresh',reload),button('Privacy',()=>go('/privacy'))])]
       else actions([button('Add a gift',()=>go('/import',dest:id),true),button('Share',()=>share()),button(reveal?'Hide gift status':'Reveal gift status',(){reveal=!reveal;return reload();})]),
       if(gifts.isEmpty)const Text('No gifts yet.'),
       for(int i=0;i<gifts.length;i++)panel(gifts[i],i,gifts.length),
       if(!guest)actions([button('Rename',()=>create(true)),button('Download backup',backup),button('Delete list',()async{if(await confirm('Delete list')){await api('$endpoint/delete',{});go('/');}})])
     ];
   }
   switch(path){
     case '/privacy':return [heading('Privacy'),const Text(privacy)];
     case '/import':return editor(d['lists']);
     case '/transfer':return [heading('Open as owner'),const Text('Confirm only if this private code belongs to you.'),button('Confirm owner access',()async{await api('transfer/claim',{'code':token});go('/');},true),button('Cancel',()=>go('/')),button('Use a recovery code',()=>go('/recovery'))];
     case '/recovery':return [heading('Use a recovery code'),const Text('This signs out all other devices and replaces your code.'),field('Recovery code',code,48),button('Recover lists',()=>recovery(true),true)];
     case '/settings':return [heading('Owner settings'),const Text('Without a valid recovery code or authorized browser you lose access. There is no support reset.'),
       if(d['authorized'])...[
         card([button('Create recovery code',()=>recovery(false)),button('Private owner QR',()=>share(true)),button('Cancel transfer',()async{await api('transfer/cancel',{});await dialog('Transfer cancelled',[]);})]),
         button('Download backup',backup),
         button('Delete all data',()async{if(await confirm('Delete all data')){await api('account/delete',{});go('/');}})
       ]else button('Use a recovery code',()=>go('/recovery')),
       button('Choose backup',restore)];
     case '/search':return [heading('Retailer search'),
       DropdownButton<String>(value:provider,items:const [DropdownMenuItem(value:'bol',child:Text('bol')),DropdownMenuItem(value:'amazon',child:Text('Amazon.nl'))],onChanged:busy?null:(v)=>setState((){provider=v!;results=null;})),
       field('Search terms',query,100),actions([button('Search',()async{results=(await api('search',{'query':query.text,'provider':provider}))['results'];},true),button('Paste link',()=>go('/import'))]),
       if(results?.isEmpty==true)const Text('No results. Try pasting a link.'),
       if(provider=='amazon')const Text('As an Amazon Associate I earn from qualifying purchases. Content provided by Amazon as is and subject to change or removal.'),
       for(final x in results??[])card([Text(x['title']),actions([open('Open product',x['link']),button('Add to wishlist',()=>go('/import',url:x['url']))])])];
     default:return [heading('My wishlists'),actions([button('Create list',()=>create(),true),button('Paste link',()=>go('/import')),button('Retailer search',()=>go('/search'))]),
       if(d['lists'].isEmpty)card([heading('Keep ideas for any occasion',true),const Text('Collect product links in a list and share it with friends or family. Gift status stays hidden until you reveal it.')]),
       for(final l in d['lists'])card([ListTile(contentPadding:EdgeInsets.zero,title:Text(l['title']),subtitle:Text(l['active']?'Share link active':'Sharing disabled'),trailing:const Icon(Icons.chevron_right),onTap:()=>go('/list/${l["id"]}'))]),
       if(!d['authorized'])actions([button('Use a recovery code',()=>go('/recovery')),button('Choose backup',restore)])];
   }
 }
 @override
 void dispose(){
   for(final c in [name,note,link,title,query,code]){c.dispose();}
   super.dispose();
 }
 @override
 Widget build(BuildContext context)=>Scaffold(appBar:AppBar(title:const Text(brand),leading:guest||path=='/transfer'?null:PopupMenuButton<String>(tooltip:'Menu',onSelected:(v)=>go(v),itemBuilder:(_)=>[for(final e in menu.entries)PopupMenuItem(value:e.key,child:Text(e.value))])),
 body:SafeArea(child:Align(alignment:Alignment.topCenter,child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:800),child:SingleChildScrollView(key:ValueKey(path),padding:const EdgeInsets.all(20),child:stack([
   if(busy||data==null&&failure=='')const LinearProgressIndicator(),
   if(failure!='')...[Text(failure),button('Retry',reload)],
   if(data!=null)...screen(data!)
 ]))))));
}
