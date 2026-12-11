import {
  PagesEnv,
  SESSION_COOKIE_NAME,
  createSessionToken,
  errorResponse,
  handleOptions,
  jsonResponse,
  verifySession,
} from './_shared';

interface AdminAccount {
  id: string;
  name: string;
  username: string;
  passwords: string[];
  email: string;
  phone: string;
  villageName: string;
  sellerName: string;
  picVillageId: string;
  picVillageName: string;
  picRoleTitle: string;
}

const ADMIN_ACCOUNTS: AdminAccount[] = [
  {
    id: 'admin-lembang',
    name: 'Admin Kawasan Saba Lembang',
    username: 'admin.lembang',
    passwords: ['lembang2026', 'admin123'],
    email: 'admin@sabalembang.id',
    phone: '+6287893771381',
    villageName: 'Kawasan Lembang',
    sellerName: 'Super Administrator Kawasan Lembang',
    picVillageId: 'all',
    picVillageName: 'Kawasan Lembang',
    picRoleTitle: 'Super Administrator Kawasan Lembang',
  },
  {
    id: 'admin-suntenjaya',
    name: 'Kang Asep Suhendar',
    username: 'admin.suntenjaya',
    passwords: ['suntenjaya123'],
    email: 'asep.suhendar@sabalembang.id',
    phone: '+6281220763734',
    villageName: 'Desa Wisata Suntenjaya',
    sellerName: 'Admin Desa Suntenjaya / BUMDes',
    picVillageId: 'des-01',
    picVillageName: 'Desa Wisata Suntenjaya',
    picRoleTitle: 'Admin Desa Suntenjaya',
  },
  {
    id: 'admin-cikole',
    name: 'Kang Dadan Ridwan',
    username: 'admin.cikole',
    passwords: ['cikole123'],
    email: 'dadan.cikole@sabalembang.id',
    phone: '+6282133449988',
    villageName: 'Desa Wisata Cikole',
    sellerName: 'Admin Desa Wisata Cikole',
    picVillageId: 'des-03',
    picVillageName: 'Desa Wisata Cikole',
    picRoleTitle: 'Admin Desa Cikole',
  },
  {
    id: 'admin-jayagiri',
    name: 'Teh Eni Rohaeni',
    username: 'admin.jayagiri',
    passwords: ['jayagiri123'],
    email: 'eni.jayagiri@sabalembang.id',
    phone: '+6285722337711',
    villageName: 'Desa Wisata Jayagiri',
    sellerName: 'Admin Desa Wisata Jayagiri',
    picVillageId: 'des-04',
    picVillageName: 'Desa Wisata Jayagiri',
    picRoleTitle: 'Admin Desa Jayagiri',
  },
  {
    id: 'admin-wangunsari',
    name: 'Kang Sandi Permana',
    username: 'admin.wangunsari',
    passwords: ['wangunsari123'],
    email: 'sandi.wangunsari@sabalembang.id',
    phone: '+6281809115544',
    villageName: 'Desa Wisata Wangunsari',
    sellerName: 'Admin Desa Wisata Wangunsari',
    picVillageId: 'des-05',
    picVillageName: 'Desa Wisata Wangunsari',
    picRoleTitle: 'Admin Desa Wangunsari',
  },
  {
    id: 'admin-gudangkahuripan',
    name: 'Teh Rina Melati',
    username: 'admin.gudangkahuripan',
    passwords: ['gudang123', 'gudangkahuripan123'],
    email: 'rina.gudangkahuripan@sabalembang.id',
    phone: '+6281233447788',
    villageName: 'Desa Wisata Gudangkahuripan',
    sellerName: 'Admin Desa Wisata Gudangkahuripan',
    picVillageId: 'des-07',
    picVillageName: 'Desa Wisata Gudangkahuripan',
    picRoleTitle: 'Admin Desa Gudangkahuripan',
  },
  {
    id: 'admin-sukajaya',
    name: 'Kang Wawan Kurnia',
    username: 'admin.sukajaya',
    passwords: ['sukajaya123'],
    email: 'wawan.sukajaya@sabalembang.id',
    phone: '+6281388996655',
    villageName: 'Desa Wisata Sukajaya',
    sellerName: 'Admin Desa Wisata Sukajaya',
    picVillageId: 'des-08',
    picVillageName: 'Desa Wisata Sukajaya',
    picRoleTitle: 'Admin Desa Sukajaya',
  },
];

export async function onRequestOptions() {
  return handleOptions();
}

export async function onRequestGet(context: { request: Request; env: PagesEnv }) {
  const user = await verifySession(context.request, context.env);
  return jsonResponse({ user });
}

export async function onRequestPost(context: { request: Request; env: PagesEnv }) {
  try {
    const body: any = await context.request.json();
    const isHttps = new URL(context.request.url).protocol === 'https:';
    const secureAttr = isHttps ? '; Secure' : '';

    if (body?.action === 'logout') {
      return jsonResponse(
        { ok: true },
        200,
        { 'Set-Cookie': `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureAttr}` }
      );
    }

    const cleanId = String(body?.usernameOrEmail || '').trim().toLowerCase();
    const cleanPass = String(body?.password || '').trim();

    if (!cleanId || !cleanPass) {
      return errorResponse('Username dan password wajib diisi.', 400);
    }

    const matched = ADMIN_ACCOUNTS.find(acc => {
      const normalizedId = cleanId === 'admin' ? 'admin.lembang' : cleanId;
      const userMatch =
        acc.username.toLowerCase() === normalizedId ||
        acc.email.toLowerCase() === normalizedId ||
        (normalizedId.startsWith('pic.') && acc.username.toLowerCase() === normalizedId.replace('pic.', 'admin.'));
      return userMatch && acc.passwords.includes(cleanPass);
    });

    if (!matched) {
      return errorResponse('Username atau password Admin Desa salah.', 401);
    }

    const publicUser = {
      id: matched.id,
      name: matched.name,
      username: matched.username,
      email: matched.email,
      role: 'penjual' as const,
      phone: matched.phone,
      avatar: '/images/default-avatar.svg',
      villageName: matched.villageName,
      sellerName: matched.sellerName,
      picVillageId: matched.picVillageId,
      picVillageName: matched.picVillageName,
      picRoleTitle: matched.picRoleTitle,
    };

    const token = await createSessionToken(publicUser, context.env);
    return jsonResponse(
      { user: publicUser },
      200,
      {
        'Set-Cookie': `${SESSION_COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secureAttr}`,
      }
    );
  } catch (err: any) {
    return errorResponse(err?.message || 'Auth failed', 500);
  }
}
