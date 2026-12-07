import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Lock,
  Search,
  ShieldAlert,
  Unlock,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type {
  AuditActionCategory,
  ClientProfile,
  VerificationStatus,
} from '../../types/sopra';
import { downloadCsv } from '../../lib/csvExport';
import {
  computeLoanFinancials,
  formatFcfa,
  formatShortDate,
  getTodayIsoYaounde,
} from '../../lib/financeEngine';
import { ClientAvatar } from '../ClientAvatar';
import { FilePreviewModal, type PreviewFileTarget } from '../FilePreviewModal';
import {
  AccountStatusDisplay,
  VerificationStatusDisplay,
} from '../StatusText';

export type AdminUpdateFn = (
  clientId: string,
  updater: (prev: ClientProfile) => ClientProfile,
  audit?: {
    category: AuditActionCategory;
    targetId: string;
    summary: string;
    details: string;
  }
) => void;

interface AdminKycViewProps {
  profiles: ClientProfile[];
  authToken: string | null;
  referenceDate: string;
  onUpdateClient: AdminUpdateFn;
}

export function AdminKycView({
  profiles,
  authToken,
  referenceDate,
  onUpdateClient,
}: AdminKycViewProps) {
  const [filterMode, setFilterMode] = useState<'PENDING' | 'ALL'>('PENDING');
  const [notesByClient, setNotesByClient] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewFileTarget | null>(null);

  const visibleProfiles = useMemo(() => {
    if (filterMode === 'ALL') return profiles;
    return profiles.filter(
      (p) =>
        p.verificationStatus !== 'VERIFIE' ||
        p.documents.some((d) => d.status !== 'VERIFIE')
    );
  }, [profiles, filterMode]);

  const pendingSensitiveChanges = useMemo(
    () =>
      profiles.flatMap((p) =>
        p.sensitiveChangeRequests
          .filter((req) => req.status === 'EN_ATTENTE')
          .map((req) => ({ client: p, req }))
      ),
    [profiles]
  );

  const handleKycDecision = (
    client: ClientProfile,
    newStatus: VerificationStatus,
    label: string
  ) => {
    const note = (notesByClient[client.id] || '').trim();
    if (newStatus !== 'VERIFIE' && !note) {
      setFeedback('Merci de préciser un motif avant de refuser ou demander un complément.');
      return;
    }

    const defaultNote =
      newStatus === 'VERIFIE'
        ? note || 'Pièces d’identité contrôlées et validées par l’administration SOPRA.'
        : note;

    onUpdateClient(
      client.id,
      (prev) => ({
        ...prev,
        verificationStatus: newStatus,
        verificationNote: defaultNote,
        documents: prev.documents.map((doc) => ({
          ...doc,
          status: newStatus,
        })),
        notifications: [
          {
            id: `NOTIF-${Date.now()}`,
            title:
              newStatus === 'VERIFIE'
                ? 'Identité vérifiée avec succès'
                : newStatus === 'DOCUMENTS_COMPLEMENTAIRES'
                  ? 'Complément d’identité demandé'
                  : 'Dossier d’identité refusé',
            message: defaultNote,
            category: 'IDENTITE',
            createdAt: `${referenceDate} 11:30`,
            read: false,
          },
          ...prev.notifications,
        ],
      }),
      {
        category: 'IDENTITE',
        targetId: client.documents[0]?.id ?? client.id,
        summary: `${label} — ${client.firstName} ${client.lastName}`,
        details: defaultNote,
      }
    );

    setFeedback(`${label} enregistré pour ${client.firstName} ${client.lastName}.`);
  };

  const handleSensitiveDecision = (
    client: ClientProfile,
    requestId: string,
    approve: boolean
  ) => {
    const targetReq = client.sensitiveChangeRequests.find((r) => r.id === requestId);
    if (!targetReq) return;

    onUpdateClient(
      client.id,
      (prev) => ({
        ...prev,
        phone:
          approve && targetReq.field === 'TELEPHONE'
            ? targetReq.requestedValue
            : prev.phone,
        sensitiveChangeRequests: prev.sensitiveChangeRequests.map((r) =>
          r.id === requestId
            ? { ...r, status: approve ? 'APPROUVEE' : 'REFUSEE' }
            : r
        ),
        notifications: [
          {
            id: `NOTIF-${Date.now()}`,
            title: approve
              ? 'Modification sensible approuvée'
              : 'Modification sensible refusée',
            message: approve
              ? `Votre demande de modification (${targetReq.field === 'TELEPHONE' ? 'téléphone' : 'pièce d’identité'} → ${targetReq.requestedValue}) a été appliquée.`
              : `Votre demande de modification (${targetReq.requestedValue}) n’a pas été retenue par l’administration.`,
            category: 'IDENTITE',
            createdAt: `${referenceDate} 12:00`,
            read: false,
          },
          ...prev.notifications,
        ],
      }),
      {
        category: 'MODIFICATION_PROFIL',
        targetId: requestId,
        summary: `${approve ? 'Approbation' : 'Refus'} modification ${targetReq.field.toLowerCase()}`,
        details: `Valeur demandée : ${targetReq.requestedValue} · Motif client : ${targetReq.reason}`,
      }
    );

    setFeedback(
      `Demande ${requestId} ${approve ? 'approuvée et appliquée' : 'refusée'} pour ${client.firstName} ${client.lastName}.`
    );
  };

  const cardClass =
    'rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] dark:border-[#224129] dark:bg-[#0F2114]';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-[#152819] dark:text-[#ECF5EE]">
            Validation des identités & pièces justificatives (KYC)
          </h1>
          <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
            Aucun client ne peut soumettre une demande de prêt tant que son dossier n’est pas validé.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-full border border-[#C6D6CA] bg-[#E2ECE4] p-1 dark:border-[#224129] dark:bg-[#0A180D]">
          <button
            type="button"
            onClick={() => setFilterMode('PENDING')}
            className={`min-h-[34px] rounded-full px-3.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filterMode === 'PENDING'
                ? 'bg-[#173F1E] text-white dark:bg-[#B5F4C8] dark:text-[#071109]'
                : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE]'
            }`}
          >
            À examiner
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('ALL')}
            className={`min-h-[34px] rounded-full px-3.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filterMode === 'ALL'
                ? 'bg-[#173F1E] text-white dark:bg-[#B5F4C8] dark:text-[#071109]'
                : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE]'
            }`}
          >
            Tous les dossiers ({profiles.length})
          </button>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#179A22]/35 bg-[#E2ECE4] px-4 py-3 text-xs font-semibold text-[#173F1E] dark:border-[#6EE779]/35 dark:bg-[#132919] dark:text-[#8CE9A8]">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="underline cursor-pointer"
          >
            Fermer
          </button>
        </div>
      )}

      {visibleProfiles.length === 0 ? (
        <div className={`p-8 text-center text-sm text-[#4B604F] dark:text-[#A8C2AE] ${cardClass}`}>
          <UserCheck className="mx-auto h-7 w-7 text-[#179A22] dark:text-[#6EE779]" />
          <p className="mt-2 font-semibold text-[#152819] dark:text-[#ECF5EE]">
            Aucun dossier KYC en attente de validation.
          </p>
          <p className="mt-1 text-xs">
            Tous les comptes inscrits ont déjà été examinés. Affichez tous les dossiers pour consulter l’historique.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleProfiles.map((client) => (
            <div key={client.id} className={`p-5 sm:p-6 ${cardClass}`}>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#C6D6CA] pb-4 dark:border-[#224129]">
                <div className="flex items-center gap-3.5">
                  <ClientAvatar
                    key={client.id}
                    firstName={client.firstName}
                    lastName={client.lastName}
                    avatarUrl={client.avatarUrl}
                    avatarColor={client.avatarColor}
                    size="md"
                  />
                  <div>
                    <p className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
                      {client.firstName} {client.lastName}
                    </p>
                    <p className="font-mono text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                      {client.id} · {client.phone} · inscrit le {formatShortDate(client.registeredAt)}
                    </p>
                    <p className="mt-0.5 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                      {client.institutionOrActivity} · {client.address}
                    </p>
                  </div>
                </div>
                <VerificationStatusDisplay status={client.verificationStatus} />
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Submitted Documents */}
                <div className="space-y-2.5 lg:col-span-7">
                  <p className="text-xs font-bold text-[#152819] dark:text-[#ECF5EE]">
                    Pièces justificatives transmises ({client.documents.length})
                  </p>
                  {client.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] px-4 py-3 text-xs dark:border-[#224129] dark:bg-[#0A180D]"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#173F1E] dark:text-[#8CE9A8]" />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                            {doc.type === 'CNI'
                              ? 'Carte Nationale d’Identité (CNI)'
                              : doc.type === 'CARTE_ETUDIANT'
                                ? 'Carte d’étudiant'
                                : 'Autre pièce officielle'}
                          </p>
                          <p className="truncate font-mono text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                            N° {doc.documentNumber} · Fichier : {doc.fileName}
                            {doc.sizeBytes
                              ? ` (${Math.max(1, Math.round(doc.sizeBytes / 1024))} Ko)`
                              : ''}{' '}
                            · {formatShortDate(doc.uploadedAt)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewTarget({
                              fileId: doc.fileId,
                              fileName: doc.fileName,
                              title: `${client.firstName} ${client.lastName} · ${doc.type}`,
                              subtitle: `N° ${doc.documentNumber} · ${formatShortDate(doc.uploadedAt)}`,
                            })
                          }
                          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[#C6D6CA] bg-[#EEF4EF] px-3 py-1 text-[11px] font-semibold text-[#173F1E] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#132919] dark:text-[#8CE9A8] cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Aperçu</span>
                        </button>
                        <VerificationStatusDisplay status={doc.status} />
                      </div>
                    </div>
                  ))}
                  {client.verificationNote && (
                    <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                      Note actuelle : {client.verificationNote}
                    </p>
                  )}
                </div>

                {/* Admin Decision Controls */}
                <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 lg:col-span-5 dark:border-[#224129] dark:bg-[#0A180D]">
                  <div>
                    <label
                      htmlFor={`kyc-note-${client.id}`}
                      className="block text-xs font-semibold text-[#152819] dark:text-[#ECF5EE]"
                    >
                      Observation ou motif administratif
                    </label>
                    <textarea
                      id={`kyc-note-${client.id}`}
                      rows={2}
                      value={notesByClient[client.id] ?? ''}
                      onChange={(e) =>
                        setNotesByClient((prev) => ({ ...prev, [client.id]: e.target.value }))
                      }
                      placeholder="Ex : CNI lisible et conforme, ou photo floue à retransmettre..."
                      className="mt-1.5 w-full rounded-xl border border-[#BCCDC0] bg-[#F5F8F6] px-3 py-2 text-xs text-[#152819] placeholder:text-[#4B604F]/60 focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleKycDecision(client, 'VERIFIE', 'Validation identité KYC')
                      }
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#173F1E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Valider</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleKycDecision(
                          client,
                          'DOCUMENTS_COMPLEMENTAIRES',
                          'Demande de pièces complémentaires'
                        )
                      }
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-full border border-[#B45309]/40 bg-[#F7EFE0] px-3 py-1.5 text-xs font-semibold text-[#92400E] hover:bg-[#FEF3C7] dark:border-[#FBBF24]/40 dark:bg-[#231907] dark:text-[#FDE68A] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Complément</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleKycDecision(client, 'REFUSE', 'Refus dossier KYC')
                      }
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-full border border-[#B91C1C]/35 bg-[#F9E8E8] px-3 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] dark:border-[#F87171]/35 dark:bg-[#260D10] dark:text-[#FECACA] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Refuser</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sensitive Modification Requests */}
      <div className={`p-5 sm:p-6 ${cardClass}`}>
        <div className="flex items-center justify-between gap-2 border-b border-[#C6D6CA] pb-3 dark:border-[#224129]">
          <div>
            <h2 className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
              Demandes de modifications sensibles ({pendingSensitiveChanges.length})
            </h2>
            <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
              Changements de numéro de téléphone ou de pièce d’identité soumis par les clients.
            </p>
          </div>
        </div>

        {pendingSensitiveChanges.length === 0 ? (
          <p className="mt-4 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
            Aucune demande de modification sensible en attente.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {pendingSensitiveChanges.map(({ client, req }) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-4 dark:border-[#224129] dark:bg-[#0A180D]"
              >
                <div className="text-xs">
                  <p className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                    {client.firstName} {client.lastName} ({client.id}) ·{' '}
                    {req.field === 'TELEPHONE' ? 'Nouveau numéro' : 'Nouvelle pièce d’identité'}
                  </p>
                  <p className="mt-1 font-mono text-[#173F1E] dark:text-[#8CE9A8]">
                    Actuel : {client.phone} → Demandé : {req.requestedValue}
                  </p>
                  <p className="mt-0.5 text-[#4B604F] dark:text-[#A8C2AE]">
                    Motif : {req.reason} · Soumis le {formatShortDate(req.submittedAt)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSensitiveDecision(client, req.id, true)}
                    className="min-h-[36px] rounded-full bg-[#173F1E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer"
                  >
                    Approuver & Appliquer
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSensitiveDecision(client, req.id, false)}
                    className="min-h-[36px] rounded-full border border-[#B91C1C]/35 bg-[#F9E8E8] px-3.5 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] dark:border-[#F87171]/35 dark:bg-[#260D10] dark:text-[#FECACA] cursor-pointer"
                  >
                    Refuser
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <FilePreviewModal
        target={previewTarget}
        authToken={authToken}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
}

interface AdminClientsDirectoryViewProps {
  profiles: ClientProfile[];
  authToken: string | null;
  referenceDate: string;
  onUpdateClient: AdminUpdateFn;
  onInspectInClientPortal: (clientId: string) => void;
}

export function AdminClientsDirectoryView({
  profiles,
  authToken,
  referenceDate,
  onUpdateClient,
  onInspectInClientPortal,
}: AdminClientsDirectoryViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE_LOAN' | 'OVERDUE' | 'KYC_PENDING'>('ALL');
  const [selectedClientId, setSelectedClientId] = useState<string>(profiles[0]?.id ?? '');
  const [previewTarget, setPreviewTarget] = useState<PreviewFileTarget | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      const matchesQuery =
        !q ||
        `${p.firstName} ${p.lastName}`.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q);
      if (!matchesQuery) return false;

      if (statusFilter === 'KYC_PENDING') {
        return p.verificationStatus !== 'VERIFIE';
      }
      if (statusFilter === 'OVERDUE') {
        return (
          p.accountStatus !== 'ACTIF' ||
          p.loans.some((l) => {
            if (l.status === 'REMBOURSE') return false;
            return l.status === 'EN_RETARD' || computeLoanFinancials(l, referenceDate).isOverdue;
          })
        );
      }
      if (statusFilter === 'ACTIVE_LOAN') {
        return p.loans.some((l) => l.status !== 'REMBOURSE');
      }
      return true;
    });
  }, [profiles, search, statusFilter, referenceDate]);

  const selectedClient =
    profiles.find((p) => p.id === selectedClientId) ?? filtered[0] ?? profiles[0];

  const handleToggleAccountBlock = (client: ClientProfile) => {
    const nextStatus = client.accountStatus === 'BLOQUE' ? 'ACTIF' : 'BLOQUE';
    onUpdateClient(
      client.id,
      (prev) => ({
        ...prev,
        accountStatus: nextStatus,
        notifications: [
          {
            id: `NOTIF-${Date.now()}`,
            title:
              nextStatus === 'BLOQUE'
                ? 'Compte temporairement bloqué'
                : 'Compte réactivé par l’administration',
            message:
              nextStatus === 'BLOQUE'
                ? 'Votre compte a été restreint par l’administration. Contactez le support SOPRA.'
                : 'Votre accès aux services SOPRA a été rétabli.',
            category: 'IDENTITE',
            createdAt: `${referenceDate} 14:00`,
            read: false,
          },
          ...prev.notifications,
        ],
      }),
      {
        category: 'COMPTE_CLIENT',
        targetId: client.id,
        summary:
          nextStatus === 'BLOQUE'
            ? `Blocage administratif du compte ${client.id}`
            : `Réactivation du compte ${client.id}`,
        details: `Statut compte modifié vers ${nextStatus}.`,
      }
    );
  };

  const cardClass =
    'rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] dark:border-[#224129] dark:bg-[#0F2114]';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-[#152819] dark:text-[#ECF5EE]">
            Répertoire des clients & dossiers de prêts
          </h1>
          <p className="text-xs text-[#4B604F] dark:text-[#A8C2AE]">
            Consultez chaque dossier client, son palier de confiance et l’état de son prêt en cours.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#4B604F] dark:text-[#A8C2AE]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nom, ID SOPRA ou téléphone..."
              className="w-full rounded-full border border-[#BCCDC0] bg-[#F5F8F6] py-2 pl-9 pr-4 text-xs text-[#152819] placeholder:text-[#4B604F]/60 focus:border-[#173F1E] focus:outline-none dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#ECF5EE]"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                `sopra_clients_${getTodayIsoYaounde()}.csv`,
                [
                  'ID Client',
                  'Prénom',
                  'Nom',
                  'Téléphone',
                  'KYC',
                  'Statut Compte',
                  'Palier',
                  'Plafond (FCFA)',
                  'Prêts Soldés',
                  'Encours Dû (FCFA)',
                  'Date Inscription',
                ],
                filtered.map((client) => {
                  const activeLoan = client.loans.find((l) => l.status !== 'REMBOURSE');
                  const fin = activeLoan
                    ? computeLoanFinancials(activeLoan, referenceDate)
                    : null;
                  return [
                    client.id,
                    client.firstName,
                    client.lastName,
                    client.phone,
                    client.verificationStatus,
                    client.accountStatus,
                    client.trustLevelLabel,
                    client.borrowingCeiling,
                    client.repaidLoansCount,
                    fin ? fin.totalDueToday : 0,
                    client.registeredAt,
                  ];
                })
              )
            }
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#C6D6CA] bg-[#EEF4EF] px-3.5 py-1.5 text-xs font-semibold text-[#173F1E] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#8CE9A8] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Exporter CSV</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-1 rounded-full border border-[#C6D6CA] bg-[#E2ECE4] p-1 w-fit dark:border-[#224129] dark:bg-[#0A180D]">
        {(
          [
            { id: 'ALL', label: `Tous (${profiles.length})` },
            { id: 'ACTIVE_LOAN', label: 'Avec prêt actif' },
            { id: 'OVERDUE', label: 'Retard / Suspendus' },
            { id: 'KYC_PENDING', label: 'KYC en attente' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`min-h-[32px] rounded-full px-3.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              statusFilter === tab.id
                ? 'bg-[#173F1E] text-white dark:bg-[#B5F4C8] dark:text-[#071109]'
                : 'text-[#4B604F] hover:text-[#152819] dark:text-[#A8C2AE] dark:hover:text-[#ECF5EE]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Table */}
        <div className={`overflow-hidden lg:col-span-7 ${cardClass}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#C6D6CA] bg-[#E2ECE4] font-semibold text-[#4B604F] dark:border-[#224129] dark:bg-[#0A180D] dark:text-[#A8C2AE]">
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">KYC / Compte</th>
                  <th className="px-4 py-3 text-right">Plafond</th>
                  <th className="px-4 py-3 text-right">Encours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C6D6CA] tabular-nums dark:divide-[#224129]">
                {filtered.map((client) => {
                  const activeLoan = client.loans.find((l) => l.status !== 'REMBOURSE');
                  const fin = activeLoan
                    ? computeLoanFinancials(activeLoan, referenceDate)
                    : null;
                  const isSelected = selectedClient?.id === client.id;

                  return (
                    <tr
                      key={client.id}
                      onClick={() => setSelectedClientId(client.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#DFE9E1] dark:bg-[#162E1D]'
                          : 'hover:bg-[#E2ECE4]/70 dark:hover:bg-[#132919]/70'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <ClientAvatar
                            key={client.id}
                            firstName={client.firstName}
                            lastName={client.lastName}
                            avatarUrl={client.avatarUrl}
                            avatarColor={client.avatarColor}
                            size="sm"
                          />
                          <div>
                            <p className="font-semibold text-[#152819] dark:text-[#ECF5EE]">
                              {client.firstName} {client.lastName}
                            </p>
                            <p className="font-mono text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                              {client.id}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1">
                          <VerificationStatusDisplay status={client.verificationStatus} />
                          <AccountStatusDisplay status={client.accountStatus} />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[#152819] dark:text-[#ECF5EE]">
                        {formatFcfa(client.borrowingCeiling)}
                        <span className="block text-[10px] font-normal text-[#4B604F] dark:text-[#A8C2AE]">
                          {client.repaidLoansCount} soldé(s)
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">
                        {fin ? (
                          <span
                            className={
                              fin.isOverdue
                                ? 'text-[#B91C1C] dark:text-[#F87171]'
                                : 'text-[#173F1E] dark:text-[#8CE9A8]'
                            }
                          >
                            {formatFcfa(fin.totalDueToday)}
                          </span>
                        ) : (
                          <span className="text-[#4B604F] dark:text-[#A8C2AE]">0 FCFA</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-8 text-center text-xs text-[#4B604F] dark:text-[#A8C2AE]"
                    >
                      Aucun client ne correspond à ces critères.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Selected Client Detail Inspector */}
        {selectedClient && (
          <div className={`p-5 sm:p-6 space-y-4 lg:col-span-5 ${cardClass}`}>
            <div className="flex items-start justify-between gap-3 border-b border-[#C6D6CA] pb-4 dark:border-[#224129]">
              <div className="flex items-center gap-3">
                <ClientAvatar
                  key={selectedClient.id}
                  firstName={selectedClient.firstName}
                  lastName={selectedClient.lastName}
                  avatarUrl={selectedClient.avatarUrl}
                  avatarColor={selectedClient.avatarColor}
                  size="md"
                />
                <div>
                  <h2 className="font-display text-base font-bold text-[#152819] dark:text-[#ECF5EE]">
                    {selectedClient.firstName} {selectedClient.lastName}
                  </h2>
                  <p className="font-mono text-xs text-[#4B604F] dark:text-[#A8C2AE]">
                    {selectedClient.id} · {selectedClient.phone}
                  </p>
                </div>
              </div>
              <AccountStatusDisplay status={selectedClient.accountStatus} />
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-3 dark:border-[#224129] dark:bg-[#0A180D]">
                <dt className="text-[#4B604F] dark:text-[#A8C2AE]">Palier de confiance</dt>
                <dd className="mt-1 font-semibold text-[#152819] dark:text-[#ECF5EE]">
                  {selectedClient.trustLevelLabel}
                </dd>
                <dd className="font-mono text-[11px] text-[#173F1E] dark:text-[#8CE9A8]">
                  Max {formatFcfa(selectedClient.borrowingCeiling)}
                </dd>
              </div>
              <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-3 dark:border-[#224129] dark:bg-[#0A180D]">
                <dt className="text-[#4B604F] dark:text-[#A8C2AE]">Prêts soldés</dt>
                <dd className="mt-1 font-mono text-base font-bold tabular-nums text-[#152819] dark:text-[#ECF5EE]">
                  {selectedClient.repaidLoansCount}
                </dd>
                <dd className="text-[11px] text-[#4B604F] dark:text-[#A8C2AE]">
                  {selectedClient.loans.length} dossier(s) au total
                </dd>
              </div>
            </dl>

            <div className="space-y-1.5 text-xs">
              <p className="text-[#4B604F] dark:text-[#A8C2AE]">
                <strong className="text-[#152819] dark:text-[#ECF5EE]">Résidence :</strong>{' '}
                {selectedClient.address}
              </p>
              <p className="text-[#4B604F] dark:text-[#A8C2AE]">
                <strong className="text-[#152819] dark:text-[#ECF5EE]">Activité :</strong>{' '}
                {selectedClient.institutionOrActivity}
              </p>
              {selectedClient.sponsorId && (
                <p className="font-mono text-[#4B604F] dark:text-[#A8C2AE]">
                  <strong className="font-sans text-[#152819] dark:text-[#ECF5EE]">Parrain :</strong>{' '}
                  {selectedClient.sponsorId}
                </p>
              )}
            </div>

            {selectedClient.accountStatus === 'SUSPENDU_RETARD' && (
              <div className="flex items-start gap-2 rounded-2xl border border-[#B91C1C]/30 bg-[#F9E8E8] p-3 text-xs text-[#991B1B] dark:border-[#F87171]/30 dark:bg-[#260D10] dark:text-[#FECACA]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Compte automatiquement suspendu pour impayé. Rétabli après confirmation du solde complet.
                </span>
              </div>
            )}

            {selectedClient.documents.length > 0 && (
              <div className="space-y-2 border-t border-[#C6D6CA] pt-3 dark:border-[#224129]">
                <p className="text-xs font-bold text-[#152819] dark:text-[#ECF5EE]">
                  Pièces justificatives ({selectedClient.documents.length})
                </p>
                {selectedClient.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#C6D6CA] bg-[#E2ECE4] px-3 py-2 text-[11px] dark:border-[#224129] dark:bg-[#0A180D]"
                  >
                    <span className="truncate font-mono text-[#152819] dark:text-[#ECF5EE]">
                      {doc.type} · {doc.fileName}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewTarget({
                          fileId: doc.fileId,
                          fileName: doc.fileName,
                          title: `${selectedClient.firstName} ${selectedClient.lastName} · ${doc.type}`,
                          subtitle: `N° ${doc.documentNumber} · ${formatShortDate(doc.uploadedAt)}`,
                        })
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#C6D6CA] bg-[#EEF4EF] px-2.5 py-1 text-[11px] font-semibold text-[#173F1E] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#132919] dark:text-[#8CE9A8] cursor-pointer"
                    >
                      <Eye className="h-3 w-3" />
                      <span>Aperçu</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#C6D6CA] dark:border-[#224129]">
              <button
                type="button"
                onClick={() => onInspectInClientPortal(selectedClient.id)}
                className="flex min-h-[38px] flex-1 items-center justify-center rounded-full bg-[#173F1E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0E2B13] dark:bg-[#B5F4C8] dark:text-[#071109] cursor-pointer whitespace-nowrap shrink-0"
              >
                Voir son espace client
              </button>
              <button
                type="button"
                onClick={() => handleToggleAccountBlock(selectedClient)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedClient.accountStatus === 'BLOQUE'
                    ? 'border-[#179A22]/40 bg-[#E2ECE4] text-[#173F1E] dark:border-[#6EE779]/40 dark:bg-[#132919] dark:text-[#8CE9A8]'
                    : 'border-[#B91C1C]/35 bg-[#F9E8E8] text-[#B91C1C] dark:border-[#F87171]/35 dark:bg-[#260D10] dark:text-[#FECACA]'
                }`}
              >
                {selectedClient.accountStatus === 'BLOQUE' ? (
                  <>
                    <Unlock className="h-3.5 w-3.5" />
                    <span>Réactiver</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5" />
                    <span>Bloquer</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      <FilePreviewModal
        target={previewTarget}
        authToken={authToken}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
}
