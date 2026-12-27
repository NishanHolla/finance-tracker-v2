'use client';

import { useMemo, useState } from 'react';
import { DataGrid, GridColDef } from '@mui/x-data-grid';
import { Box, ThemeProvider, createTheme, TextField, InputAdornment } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';

const lightTheme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#2563eb' },
  },
  typography: {
    fontFamily: 'inherit',
  },
});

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
    <ThemeProvider theme={lightTheme}>
      <Box sx={{ width: '100%' }}>
        <TextField
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search…"
          size="small"
          fullWidth
          sx={{ mb: 1.5, maxWidth: 360 }}
          slotProps={{ input: {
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
              border: '1px solid #e5e7eb',
              borderRadius: 1,
              backgroundColor: '#fff',
              '& .MuiDataGrid-columnHeaders': {
                backgroundColor: '#f9fafb',
                fontWeight: 600,
              },
            }}
          />
        </Box>
      </Box>
    </ThemeProvider>
  );
}
