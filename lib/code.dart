import 'package:flutter/material.dart';
import 'package:qr/qr.dart';

class Matrix extends CustomPainter {
  final QrImage image;
  Matrix(String url):image=QrImage(QrCode.fromData(data:url,errorCorrectLevel:QrErrorCorrectLevel.M));
  int get size=>image.moduleCount+8;
  Iterable<Point> get dots sync*{
    for(int y=0;y<image.moduleCount;y++){
      for(int x=0;x<image.moduleCount;x++){
        if(image.isDark(y,x))yield (x+4,y+4);
      }
    }
  }
  String get svg=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 $size $size" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="${dots.map((p)=>'M${p.$1} ${p.$2}h1v1h-1z').join()}"/></svg>';
  @override
  void paint(Canvas canvas,Size bounds){
    canvas.drawRect(Offset.zero & bounds,Paint()..color=Colors.white);
    final s=bounds.width/size;
    final ink=Paint()..isAntiAlias=false;
    for(final p in dots){canvas.drawRect(Rect.fromLTWH(p.$1*s,p.$2*s,s,s),ink);}
  }
  @override
  bool shouldRepaint(Matrix old)=>true;
}
typedef Point=(int,int);
