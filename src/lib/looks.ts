import type { BoxColorId, BoxTierId } from "@/types/studio";

export type LookId = "onyx" | "dot" | "peach" | "otto";
export type PortraitId = LookId | "captain";
export type Finish = "graphic" | "pop" | "wash" | "club";
export interface ArtFinish {
  id: Finish;
  name: string;
  ink: string;
  paper: string;
  detail: string;
}
export const finishes: ArtFinish[] = [
  {id:"graphic", name:"Night Ink", ink:"#1946ce", paper:"#dbe7ff", detail:"Deep shadows and electric blue make the shape of those ears stand out."},
  {id:"pop", name:"Pop Check", ink:"#be3124", paper:"#ffe8bc", detail:"Red checks frame that look they give you when they’re up to something."},
  {id:"wash", name:"Watercolor", ink:"#326795", paper:"#d4ecf6", detail:"Soft washes of color pick out the wisps of fur around the ears."},
  {id:"club", name:"Varsity", ink:"#145135", paper:"#e3edb7", detail:"Team stripes and forest green give your favorite player a club badge of their own."},
];

export interface Look {
  id: LookId;
  name: string;
  breed: string;
  photo: string;
  poster: string;
  style: Finish;
  tier: BoxTierId;
  color: BoxColorId;
  title: [string,string];
  line: string;
  story: string;
  feature: string;
  alt: string;
  accent: string;
  tint: string;
}

export function galleryFile(name: string) { return "/gallery-art/" + name + ".webp"; }
export function artUrl(id: PortraitId, style: Finish) { return galleryFile(id + "-" + style); }

// Each of Captain’s four portraits comes from a different day in his album.
export function captainPhoto(style?: Finish) {
  return style ? galleryFile("captain-" + style + "-photo") : "/captain/photo.webp";
}
export const captainMoments: Record<Finish, string> = {
  graphic: "Both paws on the sofa. One ear on duty.",
  pop: "A patch of grass. A mile-wide grin.",
  wash: "Wet whiskers and a pair of very soggy ears.",
  club: "That yellow disc almost steals the show.",
};

function look(info:Omit<Look,"poster"|"photo">): Look {
  return { ...info, photo:galleryFile(info.id+"-photo"), poster:galleryFile(info.id+"-poster") };
}
export const looks: Look[] = [
  look({id:"onyx",name:"Onyx",breed:"Doberman",style:"graphic",tier:"core",color:"slate",
    title:["After","hours."],line:"Two night owls. One dress code.",
    story:"One zip of the leather jacket and Onyx is at the door. Those ears are all over his blue bandana. A tiny Onyx swings from the bag, ready for the night shift.",
    feature:"Bandana & charm",alt:"Onyx wears a cobalt bandana beside a man in black leather and sunglasses with a matching dog charm on his bag.",accent:"#1436af",tint:"#cddffa"}),
  look({id:"dot",name:"Dot",breed:"Dalmatian",style:"pop",tier:"core",color:"coral",
    title:["Seeing","double."],line:"Spots run in the family. So do checks.",
    story:"Dot brought the spots. Her best friend brought the checks. Look between the daisies on that bandana and you’ll find a few more little Dots.",
    feature:"Printed bandana",alt:"Dot the Dalmatian and her person in coordinated red and cream checks.",accent:"#bd301f",tint:"#ffe3b4"}),
  look({id:"peach",name:"Peach",breed:"Toy Poodle",style:"wash",tier:"deluxe",color:"blush",
    title:["Five more","minutes."],line:"On this couch, everyone gets a pillow.",
    story:"Peach has a pillow with her face on it. She still prefers a shoulder. Her apricot curls turn up again in watercolor, tucked between the flowers on the blanket.",
    feature:"Pillow & blanket",alt:"Apricot poodle Peach curled up with her person, an illustrated pillow and a soft throw.",accent:"#315b7d",tint:"#d3ebf4"}),
  look({id:"otto",name:"Otto",breed:"Dachshund",style:"club",tier:"core",color:"oat",
    title:["Ball","boy."],line:"Never learned to keep score. Still undefeated.",
    story:"Otto can hear a can of tennis balls pop open three courts away. On the tote, he’s already got one. On the court, he’s still negotiating for the whole can.",
    feature:"Tote & bandana",alt:"Cinnamon dachshund Otto on a green tennis court by a canvas tote printed with a dachshund.",accent:"#124c38",tint:"#e0edb3"}),
];
export const getFinish = (id:Finish) => finishes.find(f=>f.id===id)!;
export const getLook = (id:LookId) => looks.find(d=>d.id===id)!;
export const studioUrl = (dog:Pick<Look, "style" | "tier" | "color"> & {id: PortraitId}, style=dog.style, tier=dog.tier) =>
  "/studio/?look="+dog.id+"&style="+style+"&tier="+tier+"&color="+dog.color;
