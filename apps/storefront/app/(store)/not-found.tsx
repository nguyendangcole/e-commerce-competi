import NotFoundTemplate from '@/components/pages/NotFound';
import FbOpenGraphTags from '@/components/FbOpenGraphTags';
import StructuredData from '@/components/StructuredData';
import { getShop } from '@/lib/data/queries';

/** templates/404.liquid inside the store chrome, for notFound() thrown by a store page. */
export default async function NotFound() {
  const shop = await getShop();
  return (
    <>
      <title>{`Không tìm thấy trang — ${shop.name}`}</title>
      <FbOpenGraphTags title="Không tìm thấy trang" />
      <StructuredData />
      <NotFoundTemplate />
    </>
  );
}
