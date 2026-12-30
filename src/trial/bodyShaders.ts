// Anatomical coordinates are measured from the top-left of the registered frame.
// Work in camera space and project each joint's local volume about its attachment.
export const vertex = `#version 300 es
precision highp float; precision highp int;
in vec2 grid;
uniform int kind;
uniform float framing;
uniform vec4 rect;
uniform vec4 chest; // sway, inhale, yaw, forward lean
uniform vec4 shoulders; // left/right lift and elbow excursion
uniform vec3 head; // nod, roll, seconds
uniform vec3 root, joint;
uniform vec4 angles; // pitch, yaw, roll, scale
uniform vec4 anchor; // wrist texture coordinates, side, finger motion
uniform float action;
uniform vec2 shadow;
out vec2 st;
out vec2 uv;
out vec3 normal;
out float tone;
out float along;
const float PI=3.14159265;
mat2 rot(float a){float s=sin(a),c=cos(a);return mat2(c,s,-s,c);}
float hump(float k){return sqrt(max(0.,1.-k*k));}
void main(){
  st=grid;
  uv=rect.xy+grid*rect.zw;
  vec3 pos=vec3(uv,0.);
  normal=vec3(0.,0.,1.);
  tone=1.; along=0.;
  float distanceToLens=3700.;
  float delta=0.;
  if(kind==1){
    // Rounded thorax and skull. Spine, clavicles and neck influence the same continuous mesh.
    float x=uv.x-487., y=uv.y;
    float neck=1.-smoothstep(552.,866.,y);
    float spine=1.-smoothstep(726.,1672.,y);
    float sleeve=smoothstep(213.,330.,abs(x))*smoothstep(711.,1080.,y);
    float sh=mix(shoulders.x,shoulders.y,smoothstep(-209.,223.,x));
    float z=mix(172.*hump(x/410.),215.*hump(x/292.)*hump((y-390.)/360.),neck);
    z+=24.*exp(-pow(abs(y-988.)/216.,2.))*hump(x/320.);
    vec3 v=vec3(x,y-1460.,z);
    v.yz=rot(-.026*chest.w*spine)*v.yz;
    v.xz=rot(chest.z*spine)*v.xz;
    v.y+=1460.;
    v.x+=chest.x*(.14+.86*spine);
    v.y+=mix(-chest.y,sh,smoothstep(60.,310.,abs(x)))*spine;
    v.z+=chest.y*1.9*spine;
    v.x+=sleeve*mix(shoulders.z,shoulders.w,step(0.,x))*.56;
    if(neck>0.){
      vec3 n=v-vec3(0.,673.,33.);
      n.xy=rot(head.y*neck)*n.xy;
      n.yz=rot(-head.x*.006*neck)*n.yz;
      n.xz=rot(.022*sin(head.z*1.47)*neck)*n.xz;
      v=n+vec3(0.,673.,33.);
      v.y+=head.x*.5*neck;
    }
    // The ends of the long hair lag a weight shift.
    float hair=(1.-smoothstep(310.,410.,uv.x))*smoothstep(585.,885.,y)*(1.-smoothstep(1050.,1250.,y));
    v.x+=hair*3.7*sin(head.z*1.65-.75);
    tone=1.+.12*chest.z*(x/320.);
    delta=v.z-z;
    pos=vec3(v.x+487.,v.y,v.z);
  } else if(kind==2 || kind==3){
    // Tapered 3D upper arm and forearm, including the round elbow and wrist ends.
    vec3 dir=normalize(joint-root);
    vec3 axis=normalize(cross(dir,vec3(1.,0.,0.)));
    vec3 radial=axis*cos(2.*PI*grid.x)+cross(dir,axis)*sin(2.*PI*grid.x);
    float t=clamp((grid.y-.125)/.75,0.,1.);
    float cap=(grid.y-.125-t*.75)*4.*PI;
    bool upper=kind==2;
    float radius=upper?mix(71.,63.,t)+3.*sin(t*PI):mix(63.,44.,t)+11.*sin(t*PI)*pow(1.-t,1.5);
    radius+=upper?0.:action*2.;
    radius+=upper? -2.*cos(PI*t*4.) : (1.7*cos(4.*PI*t)-.8*sin(5.*PI*t));
    normal=cos(cap)*radial+sin(cap)*dir;
    pos=mix(root,joint,t)+normal*radius;
    delta=radius*normal.z;
    along=t;
  } else if(kind>=4){
    // Palm thickness, wrist pronation, knuckle flex and finger spread. Offer card is rigid.
    vec2 q=uv-anchor.xy;
    float d=0.;
    if(kind==4){
      d=20.*hump(q.x/90.)*hump((q.y+81.)/106.);
      float f=clamp((-q.y-108.)/102.,0.,1.);
      float digit=floor((q.x+100.)/25.);
      float bend=f*f*(8.+7.*sin(5.4*head.z+.65*digit)+4.*anchor.w);
      d+=bend;
      q.x+=f*(q.x*.028*anchor.w+1.62*sin(6.3*head.z+q.x*.038));
      q.y+=.1*bend;
    } else if(kind==5){
      d=17.*hump(q.x/175.)*hump(q.y/96.);
      float f=smoothstep(55.,167.,-q.x*anchor.z);
      q.y-=f*(3.7*sin(4.6*head.z+.025*q.x)+6.*anchor.w);
      d+=12.*f*anchor.w;
    } else if(kind==6){
      d=13.*hump(q.x/132.)*hump(q.y/145.);
    } else if(kind==7){
      d=23.*smoothstep(209.,283.,abs(q.x))*hump((q.y-7.)/130.);
    }
    vec3 local=vec3(q,d)*angles.w;
    local.yz=rot(angles.x)*local.yz;
    local.xz=rot(angles.y)*local.xz;
    local.xy=rot(angles.z)*local.xy;
    // The two halves of a heart share a contact plane at their fingertips.
    float factor=1.-(local.z-d)/distanceToLens;
    if(kind==6)factor=1.;
    pos=root+vec3(local.xy/factor,local.z);
    tone=1.-.042*abs(sin(angles.x))+.016*sin(angles.y);
  }
  if(kind==1)pos.xy=vec2(487.,1000.)+(pos.xy-vec2(487.,1000.))/(1.-delta/distanceToLens);
  pos.xy+=shadow;
  if(kind!=0) pos.xy=vec2(470.5,1672.)+(pos.xy-vec2(470.5,1672.))*framing;
  vec2 clip=pos.xy/vec2(941.,1672.)*2.-1.;
  gl_Position=vec4(clip.x,-clip.y,-pos.z/1490.,1.);
}`;

export const fragment = `#version 300 es
precision highp float; precision highp int;
uniform int kind;
uniform float framing;
uniform int recorded;
uniform sampler2D photo, matte, face;
uniform vec4 armL,armR;
uniform vec4 rect,anchor;
uniform vec2 shadow;
uniform float action;
in vec2 st;
in vec2 uv;
in vec3 normal;
in float tone;
in float along;
out vec4 pixel;
float contact(vec4 bones, vec2 frag){
  vec2 dir=bones.zw-bones.xy;
  float t=clamp(dot(frag-bones.xy,dir)/max(1.,dot(dir,dir)),0.,1.);
  float gap=length(frag-bones.xy-t*dir);
  return 1.-smoothstep(35.,128.,gap);
}
void main(){
  if(kind==0){pixel=texture(photo,st);return;}
  if(kind==2 || kind==3){
    vec3 n=normalize(normal);
    float side=anchor.z;
    bool upper=kind==2;
    float light=dot(n,normalize(vec3(.32*side,-.52,.79)));
    float lit=smoothstep(-.37,1.,light);
    float rim=pow(1.-max(0.,n.z),4.);
    // Use the presenter's own arm as an albedo sample, registered along the bone.
    // Bias the sample toward the inside of the wrist to avoid the jacket edge.
    float v=upper?814.+along*518.:1332.+along*312.;
    float mid=mix(158.,113.,smoothstep(1260.,1560.,v));
    float radius=mix(49.,28.,smoothstep(1334.,1545.,v));
    vec2 texel=vec2(mid-side*n.x*radius,clamp(v,1181.,1645.))/vec2(941.,1672.);
    vec3 sampleCol=texture(photo,texel).rgb;
    vec3 grain=sampleCol-textureLod(photo,texel,3.).rgb;
    float fore=upper?0.:action*smoothstep(.04,.9,along);
    vec3 low=vec3(.705,.507,.414);
    vec3 high=vec3(.910,.754,.678);
    vec3 col=mix(low,high,lit)+vec3(.018,.034,.04)*fore;
    float tint=upper?.56:mix(.68,.32,action);
    col=mix(col,sampleCol,tint)+.046*rim+.48*grain;
    if(upper)col-=.105*(1.-smoothstep(.595,.755,along));
    float fold=upper?smoothstep(.65,1.,along):1.-smoothstep(0.,.22,along);
    col-=fold*action*.041;
    // Finely mottled specular response on the curved skin surface.
    col+=.006*(fract(sin(dot(floor(uv),vec2(1.234,73.421)))*5427.13)-.5);
    pixel=vec4(col,1.);
    return;
  }
  float alpha=texture(matte,st).a;
  if(alpha<.003)discard;

  vec2 point=uv;
  if(kind==1)point.x=940.-abs(point.x-940.);
  vec3 color=texture(photo,point/vec2(textureSize(photo,0))).rgb;
  if(kind==1 && point.y<780.){
    vec2 v=point-vec2(71.355,110.285);
    vec2 crop=mat2(1.343444,.271808,-.271808,1.343444)*v/(1.87863*512.);
    if(all(greaterThan(crop,vec2(0.))) && all(lessThan(crop,vec2(1.)))){
      if(recorded==1) {
        float radius=length((crop-vec2(.50,.535))*vec2(2.12,2.10));
        color=mix(color,texture(face,point/vec2(941.,1672.)).rgb,1.-smoothstep(.59,.95,radius));
      }else{
        vec4 layer=texture(face,crop);
        color=mix(color,layer.rgb,layer.a);
      }
    }
  }
  // Blend the captured wrist texture into the articulated forearm.
  if(kind==1){
    vec2 frag=vec2(470.5,1672.)+vec2(gl_FragCoord.x-470.5,-gl_FragCoord.y)/framing-vec2(-8.,18.);
    color*=1.-.103*max(contact(armL,frag),contact(armR,frag));
  }
  if(kind==4)alpha*=1.-smoothstep(560.,600.,uv.y);
  if(kind==5)alpha*=smoothstep(-18.,29.,-(uv.x-anchor.x)*anchor.z+.63*(anchor.y-uv.y));
  if(kind==6)alpha*=smoothstep(-13.,33.,-(uv.x-anchor.x)*anchor.z+.55*(anchor.y-uv.y));
  if(kind==7)alpha*=1.-smoothstep(1230.,1287.,uv.y);
  if(shadow.y>0.){
    float front=kind==7?1.-smoothstep(1150.,1240.,uv.y):smoothstep(35.,85.,length(uv-anchor.xy));
    pixel=vec4(.12,.05,.01,alpha*.084*front);
    return;
  }
  pixel=vec4(color*tone,alpha);
}`;
