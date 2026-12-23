import React, { useEffect, useState } from 'react';
import {
  Building2,
  Save,
  Plus,
  Edit3,
  Trash2,
  Check,
  X,
  Upload,
  Tags,
  Globe,
  Mail,
  Phone,
  MapPin,
  Shield,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCategories } from '../hooks/useCategories';
import { useCompany } from '../hooks/useCompany';
import { BootstrapPayload, Category } from '../lib/types';

interface CompanySettingsViewProps {
  data: BootstrapPayload;
  onRefresh: () => void;
}

export const CompanySettingsView: React.FC<CompanySettingsViewProps> = ({ data, onRefresh }) => {
  const { updateCompany } = useCompany();
  const { createCategory, updateCategory, deleteCategory } = useCategories();
  const isAdmin = data.user.role === 'ADMIN';
  const company = data.company || {
    name: data.workspace.name,
    address: '',
    email: '',
    phone: '',
    website: '',
    logoUrl: '',
  };

  const [name, setName] = useState(company.name);
  const [address, setAddress] = useState(company.address || '');
  const [email, setEmail] = useState(company.email || '');
  const [phone, setPhone] = useState(company.phone || '');
  const [website, setWebsite] = useState(company.website || '');
  const [logoUrl, setLogoUrl] = useState(company.logoUrl || '');
  const [savingCompany, setSavingCompany] = useState(false);

  // Dynamic Categories State
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [creatingCat, setCreatingCat] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatDesc, setEditCatDesc] = useState('');

  useEffect(() => {
    setName(company.name || '');
    setAddress(company.address || '');
    setEmail(company.email || '');
    setPhone(company.phone || '');
    setWebsite(company.website || '');
    setLogoUrl(company.logoUrl || '');
  }, [company.name, company.address, company.email, company.phone, company.website, company.logoUrl]);

  if (!isAdmin) {
    return (
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] p-12 text-center space-y-2">
        <Shield className="w-8 h-8 mx-auto text-neutral-400" />
        <p className="text-sm font-semibold text-neutral-900 dark:text-white">Administrator access required</p>
        <p className="text-xs text-neutral-500">Only your company administrator can edit company details or manage dynamic categories.</p>
      </div>
    );
  }

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      toast.error('Company name must be at least 2 characters.');
      return;
    }
    setSavingCompany(true);
    try {
      await updateCompany({
        name: name.trim(),
        address: address.trim(),
        email: email.trim(),
        phone: phone.trim(),
        website: website.trim(),
        logoUrl: logoUrl.trim(),
      });
      onRefresh();
      toast.success('Company profile updated across the workspace.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update company profile.');
    } finally {
      setSavingCompany(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast.error('Please upload a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 200 * 1024) {
      toast.error('Logo image must be under 200 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) {
      toast.error('Enter a category name.');
      return;
    }
    setCreatingCat(true);
    try {
      await createCategory({ name: newCatName.trim(), description: newCatDesc.trim() });
      setNewCatName('');
      setNewCatDesc('');
      onRefresh();
      toast.success('Category added.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add category.');
    } finally {
      setCreatingCat(false);
    }
  };

  const startEditCat = (c: Category) => {
    setEditingCatId(c.id);
    setEditCatName(c.name);
    setEditCatDesc(c.description || '');
  };

  const saveEditCat = async (id: string) => {
    if (!editCatName.trim()) {
      toast.error('Category name cannot be empty.');
      return;
    }
    try {
      await updateCategory(id, { name: editCatName.trim(), description: editCatDesc.trim() });
      setEditingCatId(null);
      onRefresh();
      toast.success('Category updated (historical records preserved).');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const deleteCat = async (c: Category) => {
    try {
      await deleteCategory(c.id);
      onRefresh();
      toast.info(`Removed "${c.name}". Historical call records keep their original snapshot.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          Single-company administration · Changes apply across the entire organization
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
          Company Settings
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Company Profile Editor */}
        <form
          onSubmit={handleSaveCompany}
          className="lg:col-span-7 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-900/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Company Profile</h2>
                <p className="text-[11px] text-neutral-500">Displayed dynamically on navigation, login, and team headers</p>
              </div>
            </div>
            <button
              type="submit"
              disabled={savingCompany}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" /> {savingCompany ? 'Saving…' : 'Save Profile'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Company Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your company name"
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] px-3 py-2 text-sm font-medium text-neutral-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Contact Email (optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="contact@company.com"
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] px-3 py-2 text-xs text-neutral-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Phone Number (optional)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 123-4567"
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] px-3 py-2 text-xs text-neutral-900 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Website (optional)
              </label>
              <input
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://yourcompany.com"
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] px-3 py-2 text-xs text-neutral-900 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Business Address (optional)
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street, city, state / postal code"
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] px-3 py-2 text-xs text-neutral-900 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2 space-y-2">
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Company Logo (optional)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={logoUrl.startsWith('data:') ? '' : logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://example.com/logo.png or upload image →"
                  className="flex-1 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] px-3 py-2 text-xs text-neutral-900 dark:text-white"
                />
                <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" /> Upload
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleLogoUpload} />
                </label>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoUrl('')}
                    className="px-2.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs text-neutral-500 hover:text-rose-500 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <p className="text-[11px] text-neutral-400">PNG, JPEG, or WebP under 200 KB (or HTTPS URL).</p>
            </div>
          </div>

          {/* Live Branding Preview (only renders non-empty optional fields!) */}
          <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
            <p className="text-[11px] font-medium text-neutral-500 mb-3">Live Preview</p>
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] p-4 flex items-start gap-3.5">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={name || 'Company logo'}
                  className="w-11 h-11 rounded-xl object-cover border border-neutral-200 dark:border-neutral-800 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white font-semibold flex items-center justify-center shrink-0 text-sm">
                  {(name || 'C').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-semibold text-neutral-900 dark:text-white truncate">{name || 'Company Name'}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  {email && <span className="inline-flex items-center gap-1"><Mail className="w-3 h-3" />{email}</span>}
                  {phone && <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3" />{phone}</span>}
                  {website && <span className="inline-flex items-center gap-1"><Globe className="w-3 h-3" />{website}</span>}
                  {address && <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" />{address}</span>}
                </div>
              </div>
            </div>
          </div>
        </form>

        {/* Dynamic Categories Manager */}
        <section className="lg:col-span-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-900/60 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Tags className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Dynamic Categories</h2>
              <p className="text-[11px] text-neutral-500">Add, edit, or delete categories across the app</p>
            </div>
          </div>

          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed bg-neutral-50 dark:bg-[#0a0a0a] border border-neutral-200/70 dark:border-neutral-800 rounded-xl p-3">
            Editing or deleting a category never alters or deletes historical calls or follow-ups — past records preserve their original snapshot automatically.
          </p>

          <form onSubmit={handleCreateCategory} className="space-y-2.5">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="New category name (e.g. Healthcare, Logistics)"
              className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] px-3 py-2 text-xs text-neutral-900 dark:text-white"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
                placeholder="Description (optional)"
                className="flex-1 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] px-3 py-2 text-xs text-neutral-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={creatingCat}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </form>

          <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80 border-t border-neutral-100 dark:border-neutral-800 max-h-[380px] overflow-y-auto">
            {data.categories.length === 0 ? (
              <p className="py-6 text-center text-xs text-neutral-500">No categories yet. Add one above.</p>
            ) : (
              data.categories.map((cat) => (
                <div key={cat.id} className="py-3 flex items-center justify-between gap-2">
                  {editingCatId === cat.id ? (
                    <div className="flex-1 space-y-1.5">
                      <input
                        value={editCatName}
                        onChange={(e) => setEditCatName(e.target.value)}
                        className="w-full rounded-md border border-emerald-500 bg-white dark:bg-black px-2.5 py-1.5 text-xs text-neutral-900 dark:text-white"
                      />
                      <input
                        value={editCatDesc}
                        onChange={(e) => setEditCatDesc(e.target.value)}
                        placeholder="Description (optional)"
                        className="w-full rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-black px-2.5 py-1.5 text-[11px] text-neutral-700 dark:text-neutral-300"
                      />
                    </div>
                  ) : (
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-neutral-900 dark:text-white truncate">{cat.name}</p>
                      {cat.description && (
                        <p className="text-[11px] text-neutral-500 truncate">{cat.description}</p>
                      )}
                    </div>
                  )}
                  <div className="flex items-center gap-1 shrink-0">
                    {editingCatId === cat.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => saveEditCat(cat.id)}
                          aria-label="Save category"
                          className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCatId(null)}
                          aria-label="Cancel edit"
                          className="p-1.5 rounded-lg text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => startEditCat(cat)}
                          aria-label="Edit category"
                          className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCat(cat)}
                          aria-label="Delete category"
                          className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
