import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, Globe, MessageSquare, Plus, Search, Store, Upload } from 'lucide-react';
import { apiFetch, uploadFiles } from '../../lib/api.ts';
import type { MarketplaceListing, PageItem, UserProfile } from '../../types/app.ts';
import { EmptyState, Modal, SafeImage } from '../ui/Primitives.tsx';

const CATEGORIES = ['All', 'Electronics', 'Furniture', 'Apparel', 'Books', 'Services', 'General'];

export function MarketplacePagesView({
  me,
  onMessageSeller,
  onToast,
}: {
  me: UserProfile;
  onMessageSeller: (sellerId: number) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<'marketplace' | 'pages'>('marketplace');
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [showNewListing, setShowNewListing] = useState(false);
  const [showNewPage, setShowNewPage] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [cat, setCat] = useState('General');
  const [location, setLocation] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  const [pageName, setPageName] = useState('');
  const [pageHandle, setPageHandle] = useState('');
  const [pageCategory, setPageCategory] = useState('Community');
  const [pageDesc, setPageDesc] = useState('');

  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = async () => {
    const [mRes, pRes] = await Promise.all([
      apiFetch<{ listings: MarketplaceListing[] }>(
        `/api/marketplace?category=${encodeURIComponent(category)}&q=${encodeURIComponent(query)}`,
      ),
      apiFetch<{ pages: PageItem[] }>('/api/pages'),
    ]);
    setListings(mRes.listings);
    setPages(pRes.pages);
  };

  useEffect(() => {
    load();
  }, [category]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Marketplace &amp; Pages</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Browse local listings, contact sellers directly, and follow public creator or business pages.
          </p>
        </div>
        <button
          type="button"
          onClick={() => (tab === 'marketplace' ? setShowNewListing(true) : setShowNewPage(true))}
          className="px-4 py-2 rounded-xl bg-violet-700 text-white text-sm font-medium flex items-center gap-1.5 hover:bg-violet-800 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {tab === 'marketplace' ? 'List item' : 'Create page'}
        </button>
      </div>

      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex p-1 rounded-xl bg-slate-100 dark:bg-[#1B152A] border border-slate-200/70 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setTab('marketplace')}
            className={`px-4 py-1.5 text-xs font-medium rounded-lg ${tab === 'marketplace' ? 'bg-white dark:bg-[#241C38] shadow-sm' : 'text-slate-500'}`}
          >
            Marketplace
          </button>
          <button
            type="button"
            onClick={() => setTab('pages')}
            className={`px-4 py-1.5 text-xs font-medium rounded-lg ${tab === 'pages' ? 'bg-white dark:bg-[#241C38] shadow-sm' : 'text-slate-500'}`}
          >
            Public pages
          </button>
        </div>
        {tab === 'marketplace' && (
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && load()}
                placeholder="Search listings..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 outline-none"
              />
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {tab === 'marketplace' ? (
        !listings.length ? (
          <EmptyState
            icon={<Store className="w-6 h-6" />}
            title="No listings yet"
            description="Publish the first product or service. Payments are arranged directly between buyer and seller."
            action={
              <button type="button" onClick={() => setShowNewListing(true)} className="px-4 py-2 rounded-xl bg-violet-700 text-white text-sm font-medium">
                Publish listing
              </button>
            }
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {listings.map((item) => (
              <article key={item.id} className="rounded-2xl overflow-hidden bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 flex flex-col">
                <SafeImage
                  src={item.imagesJson[0] || '/src/assets/images/marketplace_showcase_desk_1797800519073.jpg'}
                  alt={item.title}
                  className="w-full aspect-[4/3] object-cover"
                />
                <div className="p-4 flex-1 flex flex-col space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold line-clamp-1">{item.title}</h3>
                    <span className="font-mono tabular-nums text-sm font-bold text-violet-700 dark:text-violet-400 shrink-0">
                      ${(item.priceCents / 100).toFixed(2)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {item.category} {item.location ? `· ${item.location}` : ''}
                  </div>
                  {item.description && <p className="text-xs text-slate-500 line-clamp-2">{item.description}</p>}
                  <div className="flex items-center gap-2 pt-3 mt-auto border-t border-slate-100 dark:border-slate-800">
                    {item.sellerId === me.id ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/marketplace/${item.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'sold' }),
                          });
                          load();
                          onToast('Marked as sold');
                        }}
                        className="flex-1 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                      >
                        Mark sold
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onMessageSeller(item.sellerId)}
                        className="flex-1 py-1.5 rounded-lg bg-violet-700 text-white text-xs font-medium flex items-center justify-center gap-1"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Message seller
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await apiFetch<{ isSaved: boolean }>('/api/save', {
                          method: 'POST',
                          body: JSON.stringify({ itemType: 'listing', itemId: item.id }),
                        });
                        setListings((prev) => prev.map((l) => (l.id === item.id ? { ...l, isSaved: res.isSaved } : l)));
                      }}
                      className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center"
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${item.isSaved ? 'fill-violet-600 text-violet-600' : ''}`} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )
      ) : !pages.length ? (
        <EmptyState
          icon={<Globe className="w-6 h-6" />}
          title="No public pages yet"
          description="Create a page for your organization, studio, or creator brand."
        />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {pages.map((p) => (
            <div key={p.id} className="rounded-2xl overflow-hidden bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800">
              <SafeImage src={p.coverUrl || '/src/assets/images/community_banner_creative_1797800519704.jpg'} alt={p.name} className="w-full h-28 object-cover" />
              <div className="p-4 space-y-2">
                <div className="text-sm font-semibold">{p.name}</div>
                <div className="text-xs text-slate-500">@{p.handle} · {p.category} · {p.followersCount} followers</div>
                {p.description && <p className="text-xs text-slate-500 line-clamp-2">{p.description}</p>}
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/pages/${p.id}/follow`, { method: 'POST' });
                    load();
                  }}
                  className={`w-full mt-2 py-1.5 rounded-lg text-xs font-medium ${
                    p.isFollowing ? 'bg-slate-100 dark:bg-slate-800' : 'bg-violet-700 text-white'
                  }`}
                >
                  {p.isFollowing ? 'Following' : 'Follow page'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* New Listing Modal */}
      <Modal open={showNewListing} title="Publish listing" onClose={() => setShowNewListing(false)}>
        <div className="space-y-3">
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Item title" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <div className="grid grid-cols-2 gap-2">
            <input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Price (USD)" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
            <select value={cat} onChange={(e) => setCat(e.target.value)} className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700">
              {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Condition and details" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={async (e) => {
            if (!e.target.files?.length) return;
            const uploaded = await uploadFiles(e.target.files);
            if (uploaded[0]) setImageUrl(uploaded[0].url);
          }} />
          <button type="button" onClick={() => fileRef.current?.click()} className="w-full py-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 flex items-center justify-center gap-2">
            <Upload className="w-4 h-4" /> {imageUrl ? 'Photo uploaded' : 'Upload photo (optional)'}
          </button>
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/marketplace', {
                method: 'POST',
                body: JSON.stringify({ title, description, price: Number(price), category: cat, location, imagesJson: imageUrl ? [imageUrl] : [] }),
              });
              setShowNewListing(false);
              setTitle('');
              setDescription('');
              setPrice('');
              setImageUrl('');
              load();
              onToast('Listing published');
            }}
            className="w-full py-2.5 rounded-xl bg-violet-700 text-white text-sm font-medium"
          >
            Publish
          </button>
        </div>
      </Modal>

      {/* New Page Modal */}
      <Modal open={showNewPage} title="Create public page" onClose={() => setShowNewPage(false)}>
        <div className="space-y-3">
          <input type="text" value={pageName} onChange={(e) => setPageName(e.target.value)} placeholder="Page name" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <input type="text" value={pageHandle} onChange={(e) => setPageHandle(e.target.value)} placeholder="Handle (e.g. wechatstudio)" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <input type="text" value={pageCategory} onChange={(e) => setPageCategory(e.target.value)} placeholder="Category" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <textarea rows={3} value={pageDesc} onChange={(e) => setPageDesc(e.target.value)} placeholder="Description" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/pages', {
                method: 'POST',
                body: JSON.stringify({ name: pageName, handle: pageHandle || pageName, category: pageCategory, description: pageDesc }),
              });
              setShowNewPage(false);
              load();
              onToast('Public page created');
            }}
            className="w-full py-2.5 rounded-xl bg-violet-700 text-white text-sm font-medium"
          >
            Create page
          </button>
        </div>
      </Modal>
    </div>
  );
}
