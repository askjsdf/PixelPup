import { notFound } from "next/navigation";
import { LookPage } from "@/components/Gallery";
import { looks } from "@/lib/looks";

type Props = { params: Promise<{id:string}> };
export const dynamicParams = false;
export function generateStaticParams() {
  return looks.map(({id})=>({id}));
}
async function story({params}:Props) {
  const {id} = await params;
  return looks.find(dog=>dog.id===id) ?? notFound();
}
export async function generateMetadata(props:Props) {
  const dog = await story(props);
  return {title:dog.name+" the "+dog.breed+" · PixelPup Gallery", description:dog.story};
}
export default async function GalleryDetail(props:Props) {
  return <LookPage id={(await story(props)).id}/>;
}
