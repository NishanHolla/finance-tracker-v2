import DashboardOutlined from '@mui/icons-material/DashboardOutlined';
import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
import SwapHorizRounded from '@mui/icons-material/SwapHorizRounded';
import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import TrendingUpRounded from '@mui/icons-material/TrendingUpRounded';
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined';
import SellOutlined from '@mui/icons-material/SellOutlined';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import FlagOutlined from '@mui/icons-material/FlagOutlined';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import PeopleOutlineRounded from '@mui/icons-material/PeopleOutlineRounded';
import CalculateOutlined from '@mui/icons-material/CalculateOutlined';
import AddRounded from '@mui/icons-material/AddRounded';
import MoreHorizRounded from '@mui/icons-material/MoreHorizRounded';
import LightModeOutlined from '@mui/icons-material/LightModeOutlined';
import DarkModeOutlined from '@mui/icons-material/DarkModeOutlined';
import PublicOutlined from '@mui/icons-material/PublicOutlined';
import FileUploadOutlined from '@mui/icons-material/FileUploadOutlined';
import MenuRounded from '@mui/icons-material/MenuRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded';
import FavoriteBorderRounded from '@mui/icons-material/FavoriteBorderRounded';
const icons={insights:DashboardOutlined,instruments:AccountBalanceOutlined,transactions:SwapHorizRounded,balances:AccountBalanceWalletOutlined,wallets:AccountBalanceWalletOutlined,holdings:TrendingUpRounded,statements:DescriptionOutlined,tags:SellOutlined,audit:FactCheckOutlined,goals:FlagOutlined,emis:CalendarMonthOutlined,splitwise:PeopleOutlineRounded,tax:CalculateOutlined,add:AddRounded,more:MoreHorizRounded,light:LightModeOutlined,dark:DarkModeOutlined,region:PublicOutlined,upload:FileUploadOutlined,menu:MenuRounded,close:CloseRounded,arrow:ArrowForwardRounded,heart:FavoriteBorderRounded};
export default function AppIcon({name,className=''}:{name:keyof typeof icons;className?:string}){const Icon=icons[name];return <Icon aria-hidden="true" className={className} sx={{fontSize:'1.15rem'}}/>;}
export function BrandMark(){return <span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><path d="M8 23V9h16M8 16h12" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><circle cx="24" cy="23" r="3" fill="currentColor"/></svg></span>;}
