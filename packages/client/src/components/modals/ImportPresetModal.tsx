import { useQueryClient } from "@tanstack/react-query";
import { getFolderImportEntries, getFolderManifestConfig } from "@marinara-engine/shared";
import { useTranslation as useUiTranslation } from "react-i18next";
import { usePresets } from "../../hooks/use-presets";
import { showConfirmDialog } from "../../lib/app-dialogs";
import { findPresetToUpdate } from "../../lib/fork/preset-update";
import { createDecisionImportTracker } from "../../lib/decision-import-notice";
import { api } from "../../lib/api-client";
import { describePresetImport, type STPresetLeftOut, type STPresetWorldInfo } from "../../lib/st-import-report";
import { formatZipReadError, isZipFile, readFilesFromZip } from "../../lib/read-zip-text";
import { ImportFileModal, type ImportFileResult } from "./ImportFileModal";

interface Props {
  open: boolean;
  onClose: () => void;
}

export function ImportPresetModal({ open, onClose }: Props) {
  const { t: localizeUi } = useUiTranslation();
  const qc = useQueryClient();
  // Fork: offer to update a preset of the same name instead of adding another copy.
  const { data: existingPresets } = usePresets();

  const handleImportFiles = async (files: File[]): Promise<ImportFileResult[]> => {
    const nextResults: ImportFileResult[] = [];
    const expandedFiles: File[] = [];
    for (const file of files) {
      if (isZipFile(file)) {
        try {
          const unpacked = await readFilesFromZip(file, [".json"]);
          if (unpacked.length === 0) {
            nextResults.push({
              filename: file.name,
              success: false,
              message: localizeUi("ui.modals.import.zipNoMatchingFiles"),
            });
          } else {
            expandedFiles.push(...unpacked);
          }
        } catch (error) {
          nextResults.push({
            filename: file.name,
            success: false,
            message: formatZipReadError(error, localizeUi),
          });
        }
      } else {
        expandedFiles.push(file);
      }
    }

    const decisionImports = createDecisionImportTracker();

    for (const file of expandedFiles) {
      try {
        const text = await file.text();
        const json = JSON.parse(text);
        const manifestEntries = getFolderImportEntries(json, ["presets"]);
        const nativePresetEnvelopes = manifestEntries
          .map((entry) => getFolderManifestConfig(entry))
          .filter(
            (entry): entry is Record<string, unknown> =>
              !!entry &&
              typeof entry === "object" &&
              !Array.isArray(entry) &&
              (entry as Record<string, unknown>).type === "marinara_preset",
          );

        if (nativePresetEnvelopes.length > 0) {
          for (const envelope of nativePresetEnvelopes) {
            // Fork: a preset you already have, under the same name, can be updated in place so
            // your chats, generation parameters and toggle picks carry over.
            const updateTarget = findPresetToUpdate(envelope, existingPresets);
            const replacePresetId =
              updateTarget &&
              (await showConfirmDialog({
                title: localizeUi("ui.modals.importpresetmodal.updateExistingPreset"),
                message: localizeUi("ui.modals.importpresetmodal.updateExistingPresetBody", {
                  value1: updateTarget.name,
                }),
                confirmLabel: localizeUi("ui.modals.importpresetmodal.updateIt"),
                cancelLabel: localizeUi("ui.modals.importpresetmodal.addACopy"),
              }))
                ? updateTarget.id
                : undefined;
            const data = await api.post<{
              success: boolean;
              error?: string;
              updated?: boolean;
              regexInstalled?: number;
            }>("/import/marinara", {
              ...envelope,
              ...(replacePresetId ? { replacePresetId } : {}),
              timestampOverrides: {
                createdAt: file.lastModified,
                updatedAt: file.lastModified,
              },
            });
            if (data.success) decisionImports.note(file.name, envelope);
            const regexNote = data.regexInstalled
              ? localizeUi("ui.modals.importpresetmodal.withValue1RegexScripts", { value1: data.regexInstalled })
              : "";
            nextResults.push({
              filename: file.name,
              success: data.success,
              message: data.success
                ? (data.updated
                    ? localizeUi("ui.modals.importpresetmodal.updatedPreset")
                    : localizeUi("ui.modals.importpresetmodal.importedPreset")) + regexNote
                : (data.error ?? localizeUi("ui.modals.importcharactermodal.importFailed")),
            });
          }
          continue;
        }

        const data = await api.post<{
          success: boolean;
          error?: string;
          parametersImported?: string[];
          parametersLeftOut?: STPresetLeftOut[];
          worldInfo?: STPresetWorldInfo;
        }>("/import/st-preset", {
          ...json,
          __filename: file.name.replace(/\.json$/i, ""),
          timestampOverrides: {
            createdAt: file.lastModified,
            updatedAt: file.lastModified,
          },
        });
        if (data.success) decisionImports.note(file.name, json);
        nextResults.push({
          filename: file.name,
          success: data.success,
          message: data.success
            ? localizeUi("ui.modals.importpresetmodal.imported")
            : (data.error ?? localizeUi("ui.modals.importcharactermodal.importFailed")),
          ...(data.success ? { details: describePresetImport(data, localizeUi) } : {}),
        });
      } catch (error) {
        nextResults.push({
          filename: file.name,
          success: false,
          message: error instanceof Error ? error.message : localizeUi("ui.modals.importcharactermodal.parseFailed"),
        });
      }
    }

    decisionImports.notify(nextResults, localizeUi);
    if (nextResults.some((result) => result.success)) {
      qc.invalidateQueries();
    }
    return nextResults;
  };

  return (
    <ImportFileModal
      open={open}
      onClose={onClose}
      title={localizeUi("ui.modals.importpresetmodal.importPreset")}
      prompt={localizeUi("ui.modals.importpresetmodal.dropOneOrMorePresetFilesHereOrClick")}
      accept=".json,.zip"
      badges={[
        { label: localizeUi("ui.modals.importcharactermodal.json") },
        { label: localizeUi("ui.modals.import.zip") },
      ]}
      onImportFiles={handleImportFiles}
    />
  );
}
