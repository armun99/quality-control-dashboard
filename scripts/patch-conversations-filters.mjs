import fs from "node:fs";

const path = "src/routes/_app/conversations.index.tsx";
let s = fs.readFileSync(path, "utf8");

const start = s.indexOf('      <SectionCard title="فیلترها">');
const end = s.indexOf("      {/* Table */}", start);
if (start === -1 || end === -1) {
  console.error("markers not found", start, end);
  process.exit(1);
}

const newFilters = `      <SectionCard title="فیلترها">
        <motion.div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-full sm:w-44">
              <label className="block text-[11px] text-muted-foreground mb-1">نام کارشناس</label>
              <div className="relative">
                <Search className="size-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="جستجو..."
                  className="w-full h-9 pr-8 pl-7 rounded-md border border-input bg-background text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="absolute left-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-muted text-muted-foreground"
                    aria-label="پاک کردن جستجو"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="min-w-[160px]">
              <label className="block text-[11px] text-muted-foreground mb-1">بازه امتیاز</label>
              <select
                value={scoreRange}
                onChange={(e) => {
                  setScoreRange(e.target.value as ScoreRangeFilter);
                  setPage(1);
                }}
                className={\`w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-ring \${activeScoreOption.selectedClass}\`}
              >
                {SCORE_RANGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className={opt.optionClass}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-[200px] flex-1 sm:max-w-xs">
              <label className="block text-[11px] text-muted-foreground mb-1">تاریخ</label>
              <JalaliDateRangePicker
                from={dateFrom}
                to={dateTo}
                onChange={(f, t) => {
                  setDateFrom(f);
                  setDateTo(t);
                  setPage(1);
                }}
                placeholder={formatJalaliDate(todayKey)}
                className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </motion.div>

            <div className="w-full sm:w-40">
              <label className="block text-[11px] text-muted-foreground mb-1">شناسه چت</label>
              <div className="relative">
                <Search className="size-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <input
                  value={chatIdSearch}
                  onChange={(e) => {
                    setChatIdSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="شناسه"
                  className="w-full h-9 pr-8 pl-7 rounded-md border border-input bg-background text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring"
                  dir="ltr"
                />
                {chatIdSearch && (
                  <button
                    type="button"
                    onClick={() => setChatIdSearch("")}
                    className="absolute left-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-muted text-muted-foreground"
                    aria-label="پاک کردن"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-9 inline-flex items-center gap-1 px-2.5 rounded-md border border-border text-xs hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="size-3" />
                <span>پاک کردن</span>
              </button>
            )}
          </div>

          <div className="pt-2 border-t border-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <select
              value={agentFilter}
              onChange={(e) => {
                setAgentFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
            >
              <option value="all">همه کارشناسان پشتیبانی</option>
              {agentIds.map((id) => (
                <option key={id} value={id}>
                  {profileMap.get(id) ?? id}
                </option>
              ))}
            </select>
            <select
              value={qcFilter}
              onChange={(e) => {
                setQcFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
            >
              <option value="all">همه کارشناسان QC</option>
              {qcIds.map((id) => (
                <option key={id} value={id}>
                  {profileMap.get(id) ?? id}
                </option>
              ))}
            </select>
            <select
              value={topicFilter}
              onChange={(e) => {
                setTopicFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
            >
              <option value="all">همه موضوعات</option>
              {CHAT_TOPICS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              value={tagFilter}
              onChange={(e) => {
                setTagFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
            >
              <option value="all">همه تگ‌ها</option>
              {EVALUATION_TAGS.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-primary/5 border border-primary/20 text-primary font-medium">
                {toPersianDigits(filtered.length)} از {toPersianDigits(evaluations.length)} ارزیابی
              </span>
            </div>
          )}
        </div>
      </SectionCard>

`;

// Fix typos in template - I used motion.div by mistake
const fixed = newFilters
  .replace(/<motion\.motion.div/g, "<div")
  .replace(/<\/motion\.div>/g, "</div>")
  .replace('        <motion.div className="space-y-3">', '        <div className="space-y-3">');

const finalBlock = fixed.replace(
  `            </motion.div>

            <motion.div className="w-full sm:w-40">`,
  `            </div>

            <div className="w-full sm:w-40">`,
);

s = s.slice(0, start) + finalBlock + s.slice(end);
fs.writeFileSync(path, s);
console.log("patched ok");
