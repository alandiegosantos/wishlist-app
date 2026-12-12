import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/material.dart';
import 'package:year_round_wishlist/main.dart' as app;
import 'package:year_round_wishlist/code.dart';
void main(){
 testWidgets('menu and privacy',(tester)async{
   await tester.pumpWidget(MaterialApp(home:app.Wishlist(transport:(p,b)async=>{'lists':[],'authorized':false})));
   await tester.pumpAndSettle();
   await tester.tap(find.byTooltip('Menu'));
   await tester.pumpAndSettle();
   await tester.tap(find.text('Privacy'));
   await tester.pumpAndSettle();
   expect(find.textContaining('Anonymous lists'),findsOneWidget);
 });
 testWidgets('create list dialog and empty list',(tester)async{
   await tester.pumpWidget(MaterialApp(home:app.Wishlist(transport:(p,b)async{
     if(p=='lists'&&b==null)return {'lists':[],'authorized':false};
     if(p=='lists')return {'id':'first'};
     return {'title':'Weekend','gifts':[]};
   })));
   await tester.pumpAndSettle();
   await tester.tap(find.text('Create list'));
   await tester.pumpAndSettle();
   await tester.enterText(find.byType(TextField),'Weekend');
   await tester.tap(find.text('Create list').last);
   await tester.pumpAndSettle();
   expect(find.text('No gifts yet.'),findsOneWidget);
   expect(find.text('Reveal gift status'),findsOneWidget);
 });
 test('QR quiet zone',(){
   final m=Matrix('https://wishlist.example/s/abc');
   expect(m.dots.every((p)=>p.$1>=4&&p.$2>=4&&p.$1<m.size-4&&p.$2<m.size-4),isTrue);
 });
}
