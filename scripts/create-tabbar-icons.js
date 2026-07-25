const fs=require('fs');
const zlib=require('zlib');
const path=require('path');
const W=81,H=81;
function crc32(buf){let c=~0;const t=new Uint32Array(256);for(let n=0;n<256;n++){let cv=n;for(let k=0;k<8;k++)cv=cv&1?0xedb88320^(cv>>>1):cv>>>1;t[n]=cv;}for(let i=0;i<buf.length;i++)c=c>>>8^t[(c^buf[i])&0xff];return (~c)>>>0;}
function chunk(type,data){const len=Buffer.alloc(4);len.writeUInt32BE(data.length);const typeB=Buffer.from(type);const crcBuf=Buffer.concat([typeB,data]);const crc=Buffer.alloc(4);crc.writeUInt32BE(crc32(crcBuf));return Buffer.concat([len,typeB,data,crc]);}
function hexRgb(h){return [parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];}
function createCanvas(){return new Uint8ClampedArray(W*H*4);}
function setPx(px,x,y,r,g,b,a=255){if(x<0||y<0||x>=W||y>=H)return;const i=(y*W+x)*4;px[i]=r;px[i+1]=g;px[i+2]=b;px[i+3]=a;}
function fillCircle(px,cx,cy,rad,r,g,b){for(let y=0;y<H;y++)for(let x=0;x<W;x++){const dx=x-cx,dy=y-cy;if(dx*dx+dy*dy<=rad*rad)setPx(px,x,y,r,g,b,255);}}
function fillRect(px,x0,y0,x1,y1,r,g,b){for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)setPx(px,x,y,r,g,b,255);}
function strokeCircle(px,cx,cy,rad,thick,r,g,b){for(let y=0;y<H;y++)for(let x=0;x<W;x++){const d=Math.sqrt((x-cx)**2+(y-cy)**2);if(d<=rad&&d>=rad-thick)setPx(px,x,y,r,g,b,255);}}
function drawObserve(px,r,g,b){strokeCircle(px,40,40,22,5,r,g,b);fillCircle(px,40,40,6,r,g,b);}
function drawAdd(px,r,g,b){fillRect(px,36,18,44,62,r,g,b);fillRect(px,18,36,62,44,r,g,b);}
function drawUser(px,r,g,b){fillCircle(px,40,28,14,r,g,b);for(let y=42;y<68;y++){const t=(y-42)/26;const half=18+t*8;fillRect(px,40-half,y,40+half,y,r,g,b);}}
function drawPerson(px,cx,headY,headR,bodyTop,bodyBottom,bodyHalf,r,g,b){
  fillCircle(px,cx,headY,headR,r,g,b);
  for(let y=bodyTop;y<=bodyBottom;y++){
    const t=(y-bodyTop)/Math.max(1,bodyBottom-bodyTop);
    const half=bodyHalf+t*4;
    fillRect(px,Math.round(cx-half),y,Math.round(cx+half),y,r,g,b);
  }
}
function drawContacts(px,r,g,b){
  drawPerson(px,30,26,10,40,64,11,r,g,b);
  drawPerson(px,52,28,9,42,64,10,r,g,b);
}
function encodePng(px){const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(W,0);ihdr.writeUInt32BE(H,4);ihdr[8]=8;ihdr[9]=6;ihdr[10]=0;ihdr[11]=0;ihdr[12]=0;const row=1+W*4;const raw=Buffer.alloc(H*row);const rowBuf=Buffer.from(px.buffer,px.byteOffset,px.byteLength);for(let y=0;y<H;y++){const off=y*row;raw[off]=0;rowBuf.copy(raw,off+1,y*W*4,(y+1)*W*4);}const idat=zlib.deflateSync(raw,{level:9});return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',idat),chunk('IEND',Buffer.alloc(0))]);}
const dir=path.join(process.cwd(),'assets','icons');
fs.mkdirSync(dir,{recursive:true});
const inactive='#9A8574',active='#8B4513';
const pairs=[['observe.png','observe',inactive],['observe-active.png','observe',active],['add.png','add',inactive],['add-active.png','add',active],['contacts.png','contacts',inactive],['contacts-active.png','contacts',active],['user.png','user',inactive],['user-active.png','user',active]];
const draw={observe:drawObserve,add:drawAdd,user:drawUser,contacts:drawContacts};
for(const [file,kind,color] of pairs){const [r,g,b]=hexRgb(color);const px=createCanvas();draw[kind](px,r,g,b);fs.writeFileSync(path.join(dir,file),encodePng(px));}
console.log('created',pairs.length,'icons');
