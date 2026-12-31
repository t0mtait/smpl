import { requireUser } from "@/lib/auth";
import { listUserCategories } from "@/lib/db";
import ItemForm from "../ItemForm";
import { ImportButton } from "./ImportButton";

export const dynamic = "force-dynamic";

export default async function NewItemPage() {
  const user = await requireUser("/items/new");
  const initialCategories = listUserCategories(user.id);

  return (
    <div className="mx-auto max-w-3xl space-y-4 sm:space-y-7">
      {/* The button sits outside the header, whose animation would trap the dialog. */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        {/* On phones the top bar has the title. */}
        <header className="animate-rise max-sm:hidden">
          <p className="eyebrow">New item</p>
          <h1 className="display mt-2 text-4xl leading-[1.1]">Add an item</h1>
          <p className="mt-2 text-[15px] text-muted">
            Catalog what you own. Add photos, values, and where it lives — you can always fill in details later.
          </p>
        </header>
        <ImportButton />
      </div>
      <ItemForm initialCategories={initialCategories} />
    </div>
  );
}
