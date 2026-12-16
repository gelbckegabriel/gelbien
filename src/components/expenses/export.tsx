"use client";

import { Download, FileImage, FileSpreadsheet, Share } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { ICONS } from "@/components/icons";
import { Button, buttonClasses } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { downloadFile } from "@/lib/files";
import { useI18n } from "@/lib/i18n";
import { drawStatement, iconKey, STATEMENT_MAX, type Statement } from "@/lib/statement";
import { useMediaQuery } from "@/lib/use-media";
import { cn } from "@/lib/utils";

const itemClass =
  "flex cursor-pointer select-none items-start gap-3 rounded-xl px-2.5 py-2.5 text-sm text-ink outline-none transition-colors data-[highlighted]:bg-white/[0.06] data-[disabled]:cursor-default data-[disabled]:opacity-50 [&_svg]:mt-0.5 [&_svg]:h-[18px] [&_svg]:w-[18px] [&_svg]:shrink-0 [&_svg]:text-gold";

/** The download button: what's listed, as a statement to look at (an image) or a file to work with (CSV). */
export function ExportMenu({ count, name, csv, statement }: { count: number; /** file name, without the extension */ name: string; csv: () => string; statement: () => Statement }) {
  const { t } = useI18n();
  const [preview, setPreview] = useState(false);
  const tooMany = count > STATEMENT_MAX;
  return (
    <>
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger
          disabled={count === 0}
          aria-label={t("exp.export")}
          title={t("exp.export")}
          className={buttonClasses("ghost", "icon", "-mr-2.5 text-ink-3 disabled:opacity-50 data-[state=open]:bg-white/5 data-[state=open]:text-ink")}
        >
          <Download className="h-[18px] w-[18px]" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            collisionPadding={12}
            className="z-50 w-[min(17rem,calc(100vw-1.5rem))] origin-[var(--radix-dropdown-menu-content-transform-origin)] rounded-2xl border border-line-strong bg-[#16161b] p-1.5 shadow-2xl shadow-black/60 data-[side=bottom]:animate-pop-in data-[side=top]:animate-pop-in-up motion-reduce:animate-none"
          >
            <DropdownMenu.Item disabled={tooMany} className={itemClass} onSelect={() => setPreview(true)}>
              <FileImage />
              <span>
                <span className="block">{t("exp.exportImage")}</span>
                <span className="block text-xs text-ink-3">{tooMany ? t("exp.exportTooMany", { n: STATEMENT_MAX }) : t("exp.exportImageHint")}</span>
              </span>
            </DropdownMenu.Item>
            <DropdownMenu.Item className={itemClass} onSelect={() => downloadFile(`${name}.csv`, csv(), "text/csv;charset=utf-8")}>
              <FileSpreadsheet />
              <span>
                <span className="block">{t("exp.exportCsv")}</span>
                <span className="block text-xs text-ink-3">{t("exp.exportCsvHint")}</span>
              </span>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <StatementSheet open={preview} onOpenChange={setPreview} name={name} statement={statement} />
    </>
  );
}

interface Page {
  file: File;
  url: string;
  width: number;
  height: number;
}

/** Shows the statement as it will be saved, then saves or shares it. */
function StatementSheet({ open, onOpenChange, name, statement }: { open: boolean; onOpenChange: (open: boolean) => void; name: string; statement: () => Statement }) {
  const { t } = useI18n();
  const touch = useMediaQuery("(pointer: coarse)");
  const [pages, setPages] = useState<Page[] | null>(null);
  const files = pages?.map((p) => p.file) ?? [];
  const canShare = files.length > 0 && typeof navigator.canShare === "function" && navigator.canShare({ files });

  const download = async () => {
    for (const [i, file] of files.entries()) {
      // browsers drop downloads that start together
      if (i > 0) await new Promise((r) => setTimeout(r, 300));
      downloadFile(file.name, file, file.type);
    }
  };
  const share = () =>
    navigator.share({ files }).catch((e: Error) => {
      // closed without choosing anything
      if (e.name !== "AbortError") toast.error(t("st.failed"));
    });

  // phones save a picture from the share menu (to Photos); computers download it
  const first = touch && canShare;
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("st.title")}
      wide
      footer={
        <div className={cn("flex gap-2", first ? "flex-row-reverse" : "justify-end")}>
          {canShare && (
            <Button variant={first ? "primary" : "secondary"} onClick={share} className={cn(first && "flex-1")}>
              <Share className="h-4 w-4" /> {t("st.share")}
            </Button>
          )}
          <Button variant={first ? "secondary" : "primary"} onClick={download} disabled={!pages} className={cn(touch && !canShare && "flex-1")}>
            <Download className="h-4 w-4" /> {files.length > 1 ? t("st.downloadMany", { n: files.length }) : t("st.download")}
          </Button>
        </div>
      }
    >
      <Preview pages={pages} onPages={setPages} name={name} statement={statement} />
    </Sheet>
  );
}

function Preview({ pages, onPages, name, statement }: { pages: Page[] | null; onPages: (pages: Page[] | null) => void; name: string; statement: () => Statement }) {
  const { t } = useI18n();
  // as it was when it opened
  const [s] = useState(statement);
  const looks = [...new Map(s.pages.flat().map((l) => [iconKey(l.look), l.look])).entries()];
  const icons = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  const draw = useEffectEvent(async () => {
    const images = new Map<string, HTMLImageElement>();
    await Promise.all([...icons.current!.children].map(async (el, i) => images.set(looks[i][0], await svgImage(el.querySelector("svg")!, looks[i][1].color))));
    const font = getComputedStyle(document.body).fontFamily;
    // a canvas doesn't wait for a font that hasn't been used in this weight yet
    await Promise.all([400, 500, 600].map((w) => document.fonts.load(`${w} 16px ${font}`)));
    return (await drawStatement(s, images, font)).map(({ blob, width, height }, i, all): Page => {
      const file = new File([blob], `${name}${all.length > 1 ? `-${i + 1}` : ""}.png`, { type: "image/png" });
      return { file, url: URL.createObjectURL(file), width, height };
    });
  });
  const ready = useEffectEvent(onPages);

  useEffect(() => {
    let made: Page[] = [];
    let gone = false;
    const drop = () => made.forEach((p) => URL.revokeObjectURL(p.url));
    // once the popup has finished arriving, so drawing doesn't make it stutter
    const id = window.setTimeout(async () => {
      try {
        made = await draw();
        if (gone) drop();
        else ready(made);
      } catch {
        if (!gone) setFailed(true);
      }
    }, 500);
    return () => {
      gone = true;
      window.clearTimeout(id);
      drop();
      ready(null);
    };
  }, []);

  return (
    <div className="space-y-4">
      {/* the app's icons, to be drawn on the statement */}
      <div ref={icons} hidden>
        {looks.map(([key, look]) => {
          const Icon = ICONS[look.icon] ?? ICONS.Package;
          return (
            <span key={key}>
              <Icon />
            </span>
          );
        })}
      </div>
      {failed ? (
        <p className="py-16 text-center text-sm text-ink-2">{t("st.failed")}</p>
      ) : pages ? (
        pages.map((p, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- drawn here, nothing to optimize
          <img key={p.url} src={p.url} width={p.width} height={p.height} alt={`${s.title}, ${s.period}${pages.length > 1 ? ` (${s.pageOf(i + 1)})` : ""}`} className="h-auto w-full animate-fade-in rounded-xl" />
        ))
      ) : (
        <Skeleton className="h-[60dvh]" />
      )}
    </div>
  );
}

/** An icon from the page as an image a canvas can draw, in its colour. */
async function svgImage(svg: SVGSVGElement, color: string): Promise<HTMLImageElement> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute("stroke", color);
  copy.setAttribute("width", "56");
  copy.setAttribute("height", "56");
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  await img.decode();
  return img;
}
