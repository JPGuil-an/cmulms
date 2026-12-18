<?php

namespace App\Http\Resources;

use App\Models\ImportBatch;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin ImportBatch */
class ImportBatchResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $summary = $this->summary ?? [];

        return [
            'id' => $this->id,
            'type' => $this->type,
            'filename' => $this->filename,
            'status' => $this->status,
            'total_rows' => $this->total_rows,
            'success_rows' => $this->success_rows,
            'error_rows' => $this->error_rows,
            'options' => $this->options,
            'preview' => $this->status === 'previewed' ? [
                'rows' => array_slice($summary['rows'] ?? [], 0, 100),
                'create_count' => count(array_filter($summary['rows'] ?? [], fn ($r) => $r['action'] === 'create')),
                'update_count' => count(array_filter($summary['rows'] ?? [], fn ($r) => $r['action'] === 'update')),
                'valid_count' => count($summary['rows'] ?? []),
                'new_sections' => $summary['new_sections'] ?? [],
            ] : null,
            'errors' => $summary['errors'] ?? [],
            'result' => $this->status === 'completed' ? [
                'created' => $summary['created'] ?? 0,
                'updated' => $summary['updated'] ?? 0,
                'has_error_report' => (bool) $this->error_report_path,
                'has_credentials' => (bool) $this->credentials_path,
            ] : null,
            'message' => $summary['message'] ?? null,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
