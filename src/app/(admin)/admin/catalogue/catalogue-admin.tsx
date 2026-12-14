"use client";

import { Pencil, Search, Trash2 } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  createCategoryAction,
  createProductAction,
  softDeleteCategoryAction,
  softDeleteProductAction,
  toggleAvailabilityAction,
  updateProductAction,
} from "@/app/actions/catalog";
import { useConfirm } from "@/components/app/confirm-dialog";
import { ListPagination } from "@/components/app/list-pagination";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fr } from "@/i18n/fr";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  ADMIN_PAGE_SIZE,
  clampPage,
  pageSlice,
} from "@/server/domain/pagination";
import type { PosCategory, PosProduct } from "@/types/pos-ui";

type CatalogueAdminProps = {
  initialCategories: PosCategory[];
  initialProducts: PosProduct[];
};

export function CatalogueAdmin({
  initialCategories,
  initialProducts,
}: CatalogueAdminProps) {
  const [categories, setCategories] = useState(initialCategories);
  const [products, setProducts] = useState(initialProducts);
  const [categoryName, setCategoryName] = useState("");
  const [productName, setProductName] = useState("");
  const [productPrice, setProductPrice] = useState("");
  const [productCategoryId, setProductCategoryId] = useState(
    initialCategories[0]?.id ?? "",
  );
  const [search, setSearch] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<PosProduct | null>(null);
  const [editName, setEditName] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editCategoryId, setEditCategoryId] = useState("");
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();

  const categoryById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const productCountByCategory = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
    }
    return counts;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("fr");
    return products.filter((p) => {
      if (filterCategoryId !== "all" && p.categoryId !== filterCategoryId) {
        return false;
      }
      if (!q) return true;
      const catName = categoryById.get(p.categoryId) ?? "";
      return (
        p.name.toLocaleLowerCase("fr").includes(q) ||
        catName.toLocaleLowerCase("fr").includes(q)
      );
    });
  }, [products, search, filterCategoryId, categoryById]);

  const currentPage = clampPage(page, filteredProducts.length);
  const pageProducts = pageSlice(filteredProducts, currentPage);

  function openEdit(product: PosProduct) {
    setEditing(product);
    setEditName(product.name);
    setEditPrice(String(product.priceTtc));
    setEditCategoryId(product.categoryId);
  }

  function closeEdit(open: boolean) {
    if (!open) {
      setEditing(null);
    }
  }

  function addCategory() {
    const name = categoryName.trim();
    if (!name) return;
    startTransition(async () => {
      try {
        const created = await createCategoryAction({ name });
        setCategories((prev) => [
          ...prev,
          {
            id: created.id,
            name: created.name,
            sortOrder: created.sortOrder,
          },
        ]);
        if (!productCategoryId) setProductCategoryId(created.id);
        setCategoryName("");
        toast.success(fr.common.save);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  function addProduct() {
    const name = productName.trim();
    const price = Number.parseInt(productPrice, 10);
    if (!name || !productCategoryId || !Number.isFinite(price) || price < 0) {
      return;
    }
    startTransition(async () => {
      try {
        const created = await createProductAction({
          categoryId: productCategoryId,
          name,
          priceTtc: price,
        });
        setProducts((prev) => [
          ...prev,
          {
            id: created.id,
            categoryId: created.categoryId,
            name: created.name,
            priceTtc: created.priceTtc,
            isAvailable: created.isAvailable,
            kind: created.kind,
          },
        ]);
        setProductName("");
        setProductPrice("");
        toast.success(fr.common.save);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  function saveEdit() {
    if (!editing) return;
    const name = editName.trim();
    const price = Number.parseInt(editPrice, 10);
    if (!name || !editCategoryId || !Number.isFinite(price) || price < 0) {
      return;
    }
    const productId = editing.id;
    startTransition(async () => {
      try {
        const updated = await updateProductAction({
          id: productId,
          name,
          priceTtc: price,
          categoryId: editCategoryId,
        });
        setProducts((prev) =>
          prev.map((x) =>
            x.id === productId
              ? {
                  ...x,
                  name: updated.name,
                  priceTtc: updated.priceTtc,
                  categoryId: updated.categoryId,
                }
              : x,
          ),
        );
        setEditing(null);
        toast.success(fr.common.save);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  async function removeProduct(product: PosProduct) {
    const ok = await confirm({
      title: fr.catalog.deleteProduct,
      description: fr.catalog.deleteProductConfirm.replace(
        "{name}",
        product.name,
      ),
      confirmLabel: fr.common.delete,
      tone: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      try {
        await softDeleteProductAction({ id: product.id });
        setProducts((prev) => prev.filter((x) => x.id !== product.id));
        if (editing?.id === product.id) setEditing(null);
        toast.success(fr.common.delete);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  return (
    <Tabs defaultValue="products" className="w-full">
      <TabsList className="grid w-full max-w-md grid-cols-2">
        <TabsTrigger value="products">
          {fr.catalog.products}
          <span className="text-muted-foreground ml-1 tabular-nums">
            ({products.length})
          </span>
        </TabsTrigger>
        <TabsTrigger value="categories">
          {fr.catalog.categories}
          <span className="text-muted-foreground ml-1 tabular-nums">
            ({categories.length})
          </span>
        </TabsTrigger>
      </TabsList>

      <TabsContent value="products" className="space-y-4 pt-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              aria-hidden
            />
            <Input
              className="pl-9"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={fr.catalog.searchProducts}
              aria-label={fr.common.search}
            />
          </div>
          <select
            className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm sm:w-56"
            value={filterCategoryId}
            onChange={(e) => {
              setFilterCategoryId(e.target.value);
              setPage(1);
            }}
            aria-label={fr.catalog.category}
          >
            <option value="all">{fr.catalog.allCategories}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <form
          className="border-border bg-muted/20 grid gap-3 rounded-lg border p-4 sm:grid-cols-[1fr_8rem_12rem_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            addProduct();
          }}
        >
          <p className="text-muted-foreground sm:col-span-4 text-sm font-medium">
            {fr.catalog.newProduct}
          </p>
          <div className="space-y-1">
            <Label htmlFor="prod-name">{fr.catalog.name}</Label>
            <Input
              id="prod-name"
              value={productName}
              onChange={(e) => {
                setProductName(e.target.value);
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="prod-price">{fr.catalog.price}</Label>
            <Input
              id="prod-price"
              inputMode="numeric"
              value={productPrice}
              onChange={(e) => {
                setProductPrice(e.target.value);
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="prod-cat">{fr.catalog.category}</Label>
            <select
              id="prod-cat"
              className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
              value={productCategoryId}
              onChange={(e) => {
                setProductCategoryId(e.target.value);
              }}
              disabled={categories.length === 0}
            >
              {categories.length === 0 ? (
                <option value="">{fr.catalog.noCategories}</option>
              ) : (
                categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <Button
            type="submit"
            disabled={pending || categories.length === 0}
            className="sm:mb-0"
          >
            {fr.common.add}
          </Button>
        </form>

        {filteredProducts.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center text-sm">
            {fr.catalog.noProducts}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{fr.catalog.name}</TableHead>
                <TableHead className="hidden sm:table-cell">
                  {fr.catalog.category}
                </TableHead>
                <TableHead>{fr.catalog.price}</TableHead>
                <TableHead>{fr.catalog.availability}</TableHead>
                <TableHead className="w-[6.5rem] text-right">
                  <span className="sr-only">{fr.common.edit}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageProducts.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">
                    {p.name}
                    <span className="text-muted-foreground mt-0.5 block text-xs sm:hidden">
                      {categoryById.get(p.categoryId) ?? "—"}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden sm:table-cell">
                    {categoryById.get(p.categoryId) ?? "—"}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {formatMoney(p.priceTtc)}
                  </TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      className={cn(!p.isAvailable && "text-muted-foreground")}
                      onClick={() => {
                        startTransition(async () => {
                          try {
                            const updated = await toggleAvailabilityAction({
                              id: p.id,
                              isAvailable: !p.isAvailable,
                            });
                            setProducts((prev) =>
                              prev.map((x) =>
                                x.id === p.id
                                  ? {
                                      ...x,
                                      isAvailable: updated.isAvailable,
                                    }
                                  : x,
                              ),
                            );
                          } catch {
                            toast.error(fr.common.error);
                          }
                        });
                      }}
                    >
                      {p.isAvailable
                        ? fr.catalog.available
                        : fr.catalog.unavailable}
                    </Button>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        disabled={pending}
                        aria-label={`${fr.common.edit} ${p.name}`}
                        onClick={() => {
                          openEdit(p);
                        }}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive size-8"
                        disabled={pending}
                        aria-label={`${fr.catalog.deleteProduct} ${p.name}`}
                        onClick={() => {
                          removeProduct(p);
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <ListPagination
          page={currentPage}
          total={filteredProducts.length}
          pageSize={ADMIN_PAGE_SIZE}
          onPageChange={setPage}
        />
      </TabsContent>

      <TabsContent value="categories" className="space-y-4 pt-4">
        <form
          className="border-border bg-muted/20 flex flex-wrap items-end gap-3 rounded-lg border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            addCategory();
          }}
        >
          <p className="text-muted-foreground w-full text-sm font-medium">
            {fr.catalog.newCategory}
          </p>
          <div className="min-w-[12rem] flex-1 space-y-1">
            <Label htmlFor="cat-name">{fr.catalog.name}</Label>
            <Input
              id="cat-name"
              value={categoryName}
              onChange={(e) => {
                setCategoryName(e.target.value);
              }}
            />
          </div>
          <Button type="submit" disabled={pending}>
            {fr.common.add}
          </Button>
        </form>

        {categories.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center text-sm">
            {fr.catalog.noCategories}
          </p>
        ) : (
          <ul className="divide-border divide-y rounded-lg border">
            {categories.map((c) => {
              const count = productCountByCategory.get(c.id) ?? 0;
              return (
                <li
                  key={c.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{c.name}</p>
                    <p className="text-muted-foreground text-xs">
                      {fr.catalog.productCount.replace("{n}", String(count))}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() => {
                      startTransition(async () => {
                        try {
                          await softDeleteCategoryAction({ id: c.id });
                          setCategories((prev) => {
                            const next = prev.filter((x) => x.id !== c.id);
                            setProductCategoryId((cur) =>
                              cur === c.id ? (next[0]?.id ?? "") : cur,
                            );
                            return next;
                          });
                          setFilterCategoryId((cur) =>
                            cur === c.id ? "all" : cur,
                          );
                        } catch {
                          toast.error(fr.common.error);
                        }
                      });
                    }}
                  >
                    {fr.common.delete}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </TabsContent>

      <Dialog open={editing !== null} onOpenChange={closeEdit}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{fr.catalog.editProduct}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="edit-prod-name">{fr.catalog.name}</Label>
              <Input
                id="edit-prod-name"
                value={editName}
                onChange={(e) => {
                  setEditName(e.target.value);
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-prod-price">{fr.catalog.price}</Label>
              <Input
                id="edit-prod-price"
                inputMode="numeric"
                value={editPrice}
                onChange={(e) => {
                  setEditPrice(e.target.value);
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-prod-cat">{fr.catalog.category}</Label>
              <select
                id="edit-prod-cat"
                className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                value={editCategoryId}
                onChange={(e) => {
                  setEditCategoryId(e.target.value);
                }}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditing(null);
              }}
            >
              {fr.common.cancel}
            </Button>
            <Button type="button" disabled={pending} onClick={saveEdit}>
              {fr.common.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}
