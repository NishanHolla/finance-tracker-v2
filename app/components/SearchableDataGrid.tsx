'use client';

import { useMemo, useState } from 'react';
import { DataGrid, GridColDef } from '@mui/x-data-grid';
import { Box, TextField, InputAdornment } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';

function rowMatchesSearch(row: Record<string, unknown>, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;

  return Object.entries(row).some(([key, value]) => {
    if (key === 'raw' || key === 'id' || value == null || typeof value === 'object') {
      return false;
    }
    return String(value).toLowerCase().includes(q);
  });
}

type SearchableDataGridProps = {
  rows: Record<string, any>[];
  columns: GridColDef[];
  height?: number;
  getRowId?: (row: any) => string | number;
  loading?: boolean;
  emptyMessage?: string;
};

export default function SearchableDataGrid({
  rows,
  columns,
  height = 520,
  getRowId,
  loading = false,
  emptyMessage = 'No rows',
}: SearchableDataGridProps) {
  const [search, setSearch] = useState('');

  const filteredRows = useMemo(
    () => rows.filter((row) => rowMatchesSearch(row, search)),
    [rows, search]
  );

  return (
    <>
      <Box sx={{ width: '100%' }}>
        <TextField
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search…"
          size="small"
          fullWidth
          sx={{ mb: 2, maxWidth: 380, '& .MuiOutlinedInput-root': {borderRadius:'10px', backgroundColor:'background.paper'} }}
          slotProps={{ htmlInput:{'aria-label':'Search records'}, input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" sx={{ color: 'text.secondary' }} />
              </InputAdornment>
            ),
          } }}
        />
        <Box sx={{ height, width: '100%' }}>
          <DataGrid
            rows={filteredRows}
            columns={columns}
            getRowId={getRowId}
            loading={loading}
            disableRowSelectionOnClick
            pageSizeOptions={[10, 25, 50, 100]}
            initialState={{
              pagination: { paginationModel: { pageSize: 25 } },
            }}
            localeText={{
              noRowsLabel: search.trim() ? 'No matching rows' : emptyMessage,
            }}
            sx={{
              border: 1, borderColor: 'divider',
              borderRadius: '12px',
              fontSize: '0.8125rem',
              '& .MuiDataGrid-cell':{borderColor:'divider',display:'flex',alignItems:'center'},
              '& .MuiDataGrid-columnHeaderTitle':{fontSize:'0.72rem',fontWeight:600,letterSpacing:'0.02em'},
              '& .MuiDataGrid-row:hover':{backgroundColor:'action.hover'},
              '& .MuiDataGrid-footerContainer':{borderColor:'divider'},
              '& .MuiDataGrid-cell:focus-within':{outlineOffset:-2},
              backgroundColor: 'background.paper',
              '& .MuiDataGrid-columnHeaders': {
                backgroundColor: 'background.default',
                fontWeight: 600,
              },
            }}
          />
        </Box>
      </Box>
    </>
  );
}
