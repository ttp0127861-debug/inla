import { useEffect, useState } from "react";
import {
  getDevelopmentMinutes,
  quotationsErrorMessage,
  updateDevelopmentMinutes,
  type DevelopmentMinutes,
  type DevelopmentMinutesParticipant,
  type DevelopmentMinutesPrintPlate,
} from "../../api/quotations";
import { useAuth } from "../../auth/AuthContext";
import { Button } from "../../components/ui/Button";
import { Card, DataTable } from "../../components/ui/DataTable";
import { LoadingFieldGrid, LoadingSection } from "../../components/ui/Skeleton";
import { EditableOrViewField, ViewOnlyField } from "../../components/ui/ViewOnlyField";
import { qaIcons } from "../../components/ui/fieldIcons";
import { resolvedLineItems } from "../../lib/lineItems";
import { buildQaLineState, buildRndLineState } from "../../lib/qaRndLineData";
import { LineContextHeading, LineItemsSummaryTable } from "./quoteLineReviewUi";
import { canEditQaRndForm } from "../../lib/quotationAccess";
import { QuoteDevelopmentMinutesTabLoading } from "./quotationTabLoading";
import { useQuotationContext, useQuotationDetail, useQuotationDetailWhenReady } from "./quotationContext";

function Notice({ children }: { children: string }) {
  return <p className="mb-4 rounded-[var(--radius-sm)] bg-[#fef2f2] p-3 text-sm text-[#b91c1c]">{children}</p>;
}

function displayOrDash(text: string): string {
  return text.trim() ? text : "—";
}

function defaultPrintPlates(): DevelopmentMinutesPrintPlate[] {
  return Array.from({ length: 7 }, (_, index) => ({
    plateNo: index + 1,
    colorSystem: "",
    trame: "",
    anilox: "",
  }));
}

function normalizeMinutes(raw: DevelopmentMinutes | null | undefined): DevelopmentMinutes {
  const byNo = new Map((raw?.printPlates ?? []).map((plate) => [plate.plateNo, plate]));
  return {
    meetingPlace: raw?.meetingPlace ?? "",
    meetingDate: raw?.meetingDate ?? "",
    participants:
      raw?.participants && raw.participants.length > 0
        ? raw.participants
        : [{ seq: 1, fullName: "", department: "", jobTitle: "" }],
    designNotes: raw?.designNotes ?? "",
    sampleBoxNotes: raw?.sampleBoxNotes ?? "",
    printPlates: defaultPrintPlates().map((plate) => ({ ...plate, ...byNo.get(plate.plateNo) })),
    finishDieCut: raw?.finishDieCut ?? "",
    finishGlue: raw?.finishGlue ?? "",
    finishStaple: raw?.finishStaple ?? "",
    uvCoating: raw?.uvCoating ?? "",
    bundlingMethod: raw?.bundlingMethod ?? "",
    palletNotes: raw?.palletNotes ?? "",
    shippingNotes: raw?.shippingNotes ?? "",
    otherNotes: raw?.otherNotes ?? "",
    meetingConclusion: raw?.meetingConclusion ?? "",
  };
}

export function QuoteDevelopmentMinutesPage() {
  const detail = useQuotationDetailWhenReady();
  if (!detail) {
    return <QuoteDevelopmentMinutesTabLoading />;
  }
  return <QuoteDevelopmentMinutesPageBody />;
}

function QuoteDevelopmentMinutesPageBody() {
  const { code } = useQuotationContext();
  const detail = useQuotationDetail();
  const { user } = useAuth();
  const [minutes, setMinutes] = useState<DevelopmentMinutes>(() => normalizeMinutes(detail.developmentMinutes));
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const canEdit = canEditQaRndForm(detail, user, "R&D");
  const snapshot = detail.customerSnapshot;
  const lineItems = resolvedLineItems(detail);
  const qaLineMirror = buildQaLineState(detail);
  const rndLineMirror = buildRndLineState(detail);

  // Mã hoặc biên bản trong detail đổi → bật lại loading ngay trong render, không set trong effect.
  const [loadingFor, setLoadingFor] = useState({ code, source: detail.developmentMinutes });
  if (loadingFor.code !== code || loadingFor.source !== detail.developmentMinutes) {
    setLoadingFor({ code, source: detail.developmentMinutes });
    setLoading(true);
    setError(null);
  }

  useEffect(() => {
    let active = true;
    getDevelopmentMinutes(code)
      .then((result) => {
        if (!active) return;
        setMinutes(normalizeMinutes(result));
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        if (detail.developmentMinutes) {
          setMinutes(normalizeMinutes(detail.developmentMinutes));
        } else {
          setError(quotationsErrorMessage(loadError));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code, detail.developmentMinutes]);

  const patch = (partial: Partial<DevelopmentMinutes>) => setMinutes((prev) => ({ ...prev, ...partial }));

  const updateParticipant = (index: number, partial: Partial<DevelopmentMinutesParticipant>) => {
    setMinutes((prev) => ({
      ...prev,
      participants: (prev.participants ?? []).map((row, i) => (i === index ? { ...row, ...partial } : row)),
    }));
  };

  const addParticipant = () => {
    setMinutes((prev) => {
      const rows = prev.participants ?? [];
      return {
        ...prev,
        participants: [...rows, { seq: rows.length + 1, fullName: "", department: "", jobTitle: "" }],
      };
    });
  };

  const removeParticipant = (index: number) => {
    setMinutes((prev) => {
      const rows = (prev.participants ?? []).filter((_, i) => i !== index);
      return {
        ...prev,
        participants: rows.length
          ? rows.map((row, i) => ({ ...row, seq: i + 1 }))
          : [{ seq: 1, fullName: "", department: "", jobTitle: "" }],
      };
    });
  };

  const save = async () => {
    if (!canEdit) return;
    setPending(true);
    setError(null);
    setSaved(null);
    try {
      const next = await updateDevelopmentMinutes(code, minutes);
      setMinutes(normalizeMinutes(next));
      setSaved("Đã lưu biên bản PTDSP.");
    } catch (saveError: unknown) {
      setError(quotationsErrorMessage(saveError));
    } finally {
      setPending(false);
    }
  };

  if (loading) {
    return (
      <Card aria-busy="true" aria-label="Đang tải biên bản PTDSP">
        <h2 className="mb-1 font-semibold">Biên bản họp PTDSP (BM03-QT02-LTM)</h2>
        <p className="mb-6 text-sm text-[var(--color-text-muted)]">
          Việc B — nội dung họp phát triển sản phẩm. Tiêu chuẩn QA và phương án R&D mirror theo từng dòng từ tab QA / R&D.
        </p>
        <LoadingSection title="Khách hàng & Sales (read-only)" titleAs="h3" className="mb-6">
          <LoadingFieldGrid fields={["customer", "quantity"]} className="form-grid--tight" />
        </LoadingSection>
        <LoadingSection title="Meta cuộc họp" titleAs="h3" className="mb-6">
          <LoadingFieldGrid fields={["address", "date"]} className="form-grid--tight" />
        </LoadingSection>
        <h3 className="mb-3 font-semibold">Thành phần tham dự</h3>
        <DataTable
          loading
          columns={["STT", "Họ và tên", "Bộ phận", "Chức vụ", "Hành động"]}
          skeletonCells={["barNarrow", "barWide", "barWide", "barWide", "actions"]}
          rows={[]}
        />
      </Card>
    );
  }

  return (
    <Card>
      <h2 className="mb-1 font-semibold">Biên bản họp PTDSP (BM03-QT02-LTM)</h2>
      <p className="mb-4 text-sm text-[var(--color-text-muted)]">
        Việc B — nội dung họp phát triển sản phẩm. Tiêu chuẩn QA và phương án R&D mirror <strong className="font-semibold">theo từng dòng</strong> từ tab QA / R&D.
      </p>
      {error ? <Notice>{error}</Notice> : null}
      {saved ? <p className="mb-4 text-sm text-[#047857]">{saved}</p> : null}

      <section className="mb-6 space-y-3 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[#faf7f4] p-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">Khách hàng & Sales (read-only)</h3>
        <div className="form-grid form-grid--2 form-grid--tight">
          <ViewOnlyField
            label="Khách hàng"
            iconKind="customer"
            value={displayOrDash([snapshot?.customerCode, snapshot?.customerName].filter(Boolean).join(" — "))}
          />
          <ViewOnlyField label="Số dòng sản phẩm" iconKind="quantity" value={String(lineItems.length)} />
        </div>
      </section>

      <section className="mb-6 space-y-3">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">Dòng sản phẩm (Sales — read-only)</h3>
        <LineItemsSummaryTable lines={lineItems} />
      </section>

      <section className="mb-6 space-y-4 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[#faf7f4] p-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">Tiêu chuẩn chất lượng (QA — mirror theo dòng)</h3>
        {qaLineMirror.map((qaRow) => {
          const line = lineItems.find((l) => l.lineNumber === qaRow.lineNumber);
          if (!line) return null;
          return (
            <div key={qaRow.lineNumber} className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white p-3">
              <LineContextHeading line={line} />
              <div className="mt-3 form-grid form-grid--2 form-grid--tight">
                <ViewOnlyField label="Tiêu chuẩn — Bục (QA-09)" icon={qaIcons.burst} value={displayOrDash(qaRow.burstStandard)} />
                <ViewOnlyField label="Tiêu chuẩn — Nén (QA-10)" icon={qaIcons.compression} value={displayOrDash(qaRow.compressionStandard)} />
                <ViewOnlyField label="Tiêu chuẩn — TL (QA-11)" icon={qaIcons.weight} value={displayOrDash(qaRow.weightLimitStandard)} />
                <ViewOnlyField label="Tiêu chuẩn — KCG (QA-12)" icon={qaIcons.kcg} value={displayOrDash(qaRow.kcgStandard)} />
              </div>
              <ViewOnlyField label="KCG QA+SX đề xuất — dòng 1 (QA-13)" icon={qaIcons.proposal} value={displayOrDash(qaRow.kcgQaSxProposal1)} />
              <ViewOnlyField label="KCG QA+SX đề xuất — dòng 2 (QA-14)" icon={qaIcons.proposal} value={displayOrDash(qaRow.kcgQaSxProposal2)} />
              <ViewOnlyField label="KCG QA+SX đề xuất — dòng 3 (QA-15)" icon={qaIcons.proposal} value={displayOrDash(qaRow.kcgQaSxProposal3)} />
            </div>
          );
        })}
      </section>

      <section className="mb-6 space-y-4 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[#faf7f4] p-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">R&D — mirror theo dòng</h3>
        {rndLineMirror.map((rndRow) => {
          const line = lineItems.find((l) => l.lineNumber === rndRow.lineNumber);
          if (!line) return null;
          return (
            <div key={rndRow.lineNumber} className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white p-3">
              <LineContextHeading line={line} />
              <div className="mt-3 form-grid form-grid--2 form-grid--tight">
                <ViewOnlyField label="Phương án sản xuất (RND-11)" icon={qaIcons.plan} value={displayOrDash(rndRow.productionPlan)} />
                <ViewOnlyField label="Ghi chú kỹ thuật (RND-05)" icon={qaIcons.note} value={displayOrDash(rndRow.rndNote)} />
                <ViewOnlyField label="Chi phí bản in (RND-01)" icon={qaIcons.plate} value={displayOrDash(rndRow.printingPlateCost)} />
                <ViewOnlyField label="Chi phí khuôn bế (RND-02)" icon={qaIcons.die} value={displayOrDash(rndRow.dieCost)} />
              </div>
            </div>
          );
        })}
      </section>

      <section className="mb-6 space-y-4">
        <h3 className="font-semibold">Meta cuộc họp</h3>
        <div className="form-grid form-grid--2">
          <EditableOrViewField
            viewOnly={!canEdit}
            label="Địa điểm họp (BM03-M01)"
            iconKind="address"
            value={minutes.meetingPlace ?? ""}
            onChange={(value) => patch({ meetingPlace: value })}
          />
          <EditableOrViewField
            viewOnly={!canEdit}
            label="Ngày họp (BM03-M02)"
            iconKind="date"
            type="date"
            value={minutes.meetingDate ?? ""}
            onChange={(value) => patch({ meetingDate: value })}
          />
        </div>
      </section>

      <section className="mb-6 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">Thành phần tham dự</h3>
          {canEdit ? (
            <Button type="button" variant="secondary" onClick={addParticipant}>
              Thêm dòng
            </Button>
          ) : null}
        </div>
        {(minutes.participants ?? []).length === 0 ? (
          <DataTable
            columns={["STT", "Họ và tên", "Bộ phận", "Chức vụ", "Hành động"]}
            rows={[]}
            emptyHint={canEdit ? "Nhấn «Thêm dòng» để thêm thành phần tham dự." : undefined}
          />
        ) : (
        <div className="space-y-3">
          {(minutes.participants ?? []).map((row, index) => (
            <div
              key={index}
              className="form-grid form-grid--tight rounded border border-[var(--color-border)] p-3 md:grid-cols-[64px_1fr_1fr_1fr_auto]"
            >
              <ViewOnlyField label="STT" iconKind="number" value={String(row.seq)} />
              <EditableOrViewField
                viewOnly={!canEdit}
                label="Họ và tên"
                iconKind="contact"
                value={row.fullName}
                onChange={(value) => updateParticipant(index, { fullName: value })}
              />
              <EditableOrViewField
                viewOnly={!canEdit}
                label="Bộ phận"
                iconKind="text"
                value={row.department}
                onChange={(value) => updateParticipant(index, { department: value })}
              />
              <EditableOrViewField
                viewOnly={!canEdit}
                label="Chức vụ"
                iconKind="text"
                value={row.jobTitle ?? ""}
                onChange={(value) => updateParticipant(index, { jobTitle: value })}
              />
              {canEdit && (minutes.participants?.length ?? 0) > 1 ? (
                <div className="flex items-end">
                  <Button type="button" variant="text" onClick={() => removeParticipant(index)}>
                    Xóa
                  </Button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
        )}
      </section>

      <section className="form-section-gap form-grid form-grid--2">
        <EditableOrViewField
          label="Thiết kế (BM03-R01)"
          as="textarea"
          value={minutes.designNotes ?? ""}
          onChange={(value) => patch({ designNotes: value })}
          viewOnly={!canEdit}
        />
        <EditableOrViewField
          label="Thùng mẫu (BM03-R02)"
          as="textarea"
          value={minutes.sampleBoxNotes ?? ""}
          onChange={(value) => patch({ sampleBoxNotes: value })}
          viewOnly={!canEdit}
        />
      </section>

      <section className="form-section-gap form-grid form-grid--tight md:grid-cols-3">
        <EditableOrViewField label="Tạo bóng (UV) (BM03-R23)" value={minutes.uvCoating ?? ""} onChange={(v) => patch({ uvCoating: v })} viewOnly={!canEdit} />
        <EditableOrViewField
          label="Vận chuyển / giao hàng (BM03-R26)"
          as="textarea"
          value={minutes.shippingNotes ?? ""}
          onChange={(v) => patch({ shippingNotes: v })}
          viewOnly={!canEdit}
        />
        <EditableOrViewField
          label="Kết thúc cuộc họp (BM03-R28)"
          as="textarea"
          value={minutes.meetingConclusion ?? ""}
          onChange={(v) => patch({ meetingConclusion: v })}
          viewOnly={!canEdit}
        />
      </section>

      {canEdit ? (
        <div className="flex justify-end">
          <Button disabled={pending} loading={pending} onClick={() => void save()}>
            Lưu biên bản
          </Button>
        </div>
      ) : (
        <p className="text-sm text-[var(--color-text-muted)]">Chỉ R&D có thể chỉnh sửa biên bản PTDSP.</p>
      )}
    </Card>
  );
}
