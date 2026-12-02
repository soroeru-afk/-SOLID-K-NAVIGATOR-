import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Database, Type, Plus } from 'lucide-react';
import { Category } from '../types';
import { Language, i18n } from '../i18n';
import { Theme } from '../App';
import { getFlattenedCategoryTree } from '../lib/categoryUtils';
import { normalizeStockCode, parseBulkStockLine } from '../lib/stockUtils';

interface Props {
  categories: Category[];
  onAdd: (items: {code: string, name: string, categoryId: string}[]) => void;
  language: Language;
  theme?: Theme;
}

export default function AddStockForm({ categories, onAdd, language, theme = 'paper' }: Props) {
  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [isOpen, setIsOpen] = useState(true);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [categoryId, setCategoryId] = useState('');

  const t = i18n[language];
  const flattenedCategories = getFlattenedCategoryTree(categories);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'single') {
      const normalizedCode = normalizeStockCode(code);
      if (!normalizedCode) return;
      onAdd([{ name: name.trim() || normalizedCode, code: normalizedCode, categoryId }]);
      setName('');
      setCode('');
    } else {
      if (!bulkText.trim()) return;
      const lines = bulkText.split('\n').filter(l => l.trim());
      if (lines.length === 0) return;
      
      const items = lines
        .map(line => parseBulkStockLine(line))
        .filter((item): item is { code: string; name: string } => item !== null)
        .map(item => ({
          name: item.name,
          code: item.code,
          categoryId
        }));

      if (items.length === 0) return;
      
      onAdd(items);
      setBulkText('');
      setMode('single');
    }
  };

  return (
    <div className="border border-border-main bg-panel-bg px-3 py-2 flex flex-col relative w-full shrink-0 shadow-sm transition-all">
      {/* Module Title Badge & Inline Controls */}
      <div className="flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <span className="text-[10px] text-text-dim font-bold tracking-widest uppercase">
            {t.intakeModule}
          </span>
          
          <div className="flex items-center gap-2 border-l border-border-main pl-3">
            <button 
              type="button"
              onClick={() => { setMode('single'); setIsOpen(true); }}
              className={`flex items-center gap-1 text-[10px] tracking-wider transition-colors px-1.5 py-0.5 ${
                mode === 'single' && isOpen ? 'text-text-bright font-bold bg-border-main/50' : 'text-text-dim hover:text-text-normal'
              }`}
            >
              <Type size={11} /> {t.manualInput}
            </button>
            <button 
              type="button"
              onClick={() => { setMode('bulk'); setIsOpen(true); }}
              className={`flex items-center gap-1 text-[10px] tracking-wider transition-colors px-1.5 py-0.5 ${
                mode === 'bulk' && isOpen ? 'text-text-bright font-bold bg-border-main/50' : 'text-text-dim hover:text-text-normal'
              }`}
            >
              <Database size={11} /> {t.bulkExtract}
            </button>
          </div>
        </div>

        {/* Minimize / Expand Toggle */}
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-1 text-[10px] text-text-dim hover:text-text-bright transition-colors"
          title={isOpen ? '最小化' : '展開'}
        >
          <span>{isOpen ? (language === 'EN' ? 'COLLAPSE' : '折りたたむ') : (language === 'EN' ? 'EXPAND' : '展開')}</span>
          {isOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      </div>

      {/* Slim Form Body */}
      {isOpen && (
        <form onSubmit={handleSubmit} className="mt-2 pt-2 border-t border-border-main/40">
          {mode === 'single' ? (
            <div className="flex flex-col sm:flex-row items-center gap-2 w-full">
              {/* Code input with inline placeholder */}
              <div className="w-full sm:w-40 shrink-0">
                <input
                  type="text"
                  value={code}
                  onChange={e => setCode(e.target.value)}
                  placeholder="コード (7203 / PLTR)"
                  style={{ backgroundColor: (theme === 'paper' || theme === 'gray') ? '#FFFFFF' : undefined }}
                  className="w-full h-7 px-2.5 bg-base-bg border border-border-main text-text-bright placeholder:text-text-dim/50 text-xs font-mono focus:outline-none focus:border-border-light transition-colors"
                />
              </div>

              {/* Name input */}
              <div className="w-full sm:flex-1">
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="銘柄名 (トヨタ自動車 / パランティア)"
                  style={{ backgroundColor: (theme === 'paper' || theme === 'gray') ? '#FFFFFF' : undefined }}
                  className="w-full h-7 px-2.5 bg-base-bg border border-border-main text-text-bright placeholder:text-text-dim/50 text-xs focus:outline-none focus:border-border-light transition-colors"
                />
              </div>

              {/* Target Category Select */}
              <div className="w-full sm:w-48 shrink-0 relative">
                <select 
                  value={categoryId}
                  onChange={e => setCategoryId(e.target.value)}
                  style={{ backgroundColor: theme === 'paper' ? '#FFFFFF' : undefined }}
                  className="appearance-none w-full h-7 px-2.5 pr-6 bg-base-bg border border-border-main text-text-normal text-xs focus:outline-none focus:border-border-light transition-colors cursor-pointer"
                >
                  <option value="">-- {t.unassigned} --</option>
                  {flattenedCategories.map(c => (
                    <option key={c.id} value={c.id}>{c.displayName}</option>
                  ))}
                </select>
                <div className="absolute inset-y-0 right-0 flex items-center px-1.5 pointer-events-none text-text-dim">
                  <ChevronDown size={12} />
                </div>
              </div>

              {/* Submit Button */}
              <button 
                type="submit"
                className={`w-full sm:w-auto h-7 px-3.5 text-xs font-bold shrink-0 tracking-wider flex items-center justify-center gap-1.5 transition-colors ${
                  theme === 'paper'
                    ? 'bg-[#d95430] hover:bg-[#c24523] text-white border border-[#c24523] shadow-xs'
                    : theme === 'gray'
                      ? 'bg-white hover:bg-[#f0f0f0] text-text-bright border border-border-light shadow-2xs'
                      : 'bg-border-main hover:bg-border-light text-text-bright border border-border-light'
                }`}
              >
                <Plus size={13} className={theme === 'paper' ? 'text-white' : undefined} />
                <span>{language === 'EN' ? 'ALLOCATE' : '登録'}</span>
              </button>
            </div>
          ) : (
            /* Bulk Mode (Compact) */
            <div className="flex flex-col gap-2">
              <textarea
                value={bulkText}
                onChange={e => setBulkText(e.target.value)}
                placeholder="7203 トヨタ自動車&#10;PLTR パランティア・テクノロジーズ&#10;https://us.kabutan.jp/stocks/NVDA エヌビディア"
                style={{ backgroundColor: (theme === 'paper' || theme === 'gray') ? '#FFFFFF' : undefined }}
                className="w-full h-16 p-2 bg-base-bg border border-border-main text-text-normal placeholder:text-text-dim/50 focus:outline-none focus:border-border-light transition-colors resize-none tabular-nums text-xs font-mono"
              />
              <div className="flex justify-between items-center gap-2">
                <div className="w-48 relative">
                  <select 
                    value={categoryId}
                    onChange={e => setCategoryId(e.target.value)}
                    style={{ backgroundColor: theme === 'paper' ? '#FFFFFF' : undefined }}
                    className="appearance-none w-full h-7 px-2.5 pr-6 bg-base-bg border border-border-main text-text-normal text-xs focus:outline-none focus:border-border-light transition-colors cursor-pointer"
                  >
                    <option value="">-- {t.unassigned} --</option>
                    {flattenedCategories.map(c => (
                      <option key={c.id} value={c.id}>{c.displayName}</option>
                    ))}
                  </select>
                  <div className="absolute inset-y-0 right-0 flex items-center px-1.5 pointer-events-none text-text-dim">
                    <ChevronDown size={12} />
                  </div>
                </div>
                <button 
                  type="submit"
                  className={`h-7 px-3.5 text-xs font-bold tracking-wider flex items-center gap-1.5 transition-colors ${
                    theme === 'paper'
                      ? 'bg-[#d95430] hover:bg-[#c24523] text-white border border-[#c24523] shadow-xs'
                      : theme === 'gray'
                        ? 'bg-white hover:bg-[#f0f0f0] text-text-bright border border-border-light shadow-2xs'
                        : 'bg-border-main hover:bg-border-light text-text-bright border border-border-light'
                  }`}
                >
                  <Database size={12} className={theme === 'paper' ? 'text-white' : undefined} /> {t.extractAllocate}
                </button>
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
