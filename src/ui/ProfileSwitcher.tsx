// ボックスのプロファイル切り替え UI（ステップ2の上）。
// データの実体は src/calc/profiles.ts が持ち、ここは表示と
// 操作の通知だけを行う。操作ボタンは「いま表示している
// プロファイル」に対するもの（複製・名前変更・削除）。
import AddIcon from "@mui/icons-material/Add";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControl from "@mui/material/FormControl";
import IconButton from "@mui/material/IconButton";
import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import React from "react";
import type { BoxProfile } from "../calc/profiles";

type ProfileSwitcherProps = {
	profiles: BoxProfile[];
	activeId: string;
	onSwitch: (id: string) => void;
	onAdd: () => void;
	onDuplicate: (id: string) => void;
	onRename: (id: string, name: string) => void;
	onDelete: (id: string) => void;
};

export default function ProfileSwitcher({
	profiles,
	activeId,
	onSwitch,
	onAdd,
	onDuplicate,
	onRename,
	onDelete,
}: ProfileSwitcherProps): React.JSX.Element {
	const active =
		profiles.find((profile) => profile.id === activeId) ?? profiles[0];
	const [renameOpen, setRenameOpen] = React.useState(false);
	const [renameText, setRenameText] = React.useState("");
	const [deleteOpen, setDeleteOpen] = React.useState(false);

	if (active === undefined) {
		return <></>;
	}

	const openRename = () => {
		setRenameText(active.name);
		setRenameOpen(true);
	};
	const commitRename = () => {
		onRename(active.id, renameText);
		setRenameOpen(false);
	};
	const commitDelete = () => {
		onDelete(active.id);
		setDeleteOpen(false);
	};

	return (
		<Box
			sx={{
				display: "flex",
				alignItems: "center",
				gap: 0.5,
				flexWrap: "wrap",
				mb: 1,
			}}
		>
			<FormControl size="small" sx={{ minWidth: 180, flex: "0 1 auto" }}>
				<InputLabel>ボックス</InputLabel>
				<Select
					label="ボックス"
					value={active.id}
					onChange={(e) => onSwitch(e.target.value)}
				>
					{profiles.map((profile) => (
						<MenuItem key={profile.id} value={profile.id}>
							{profile.name}
						</MenuItem>
					))}
				</Select>
			</FormControl>
			<Tooltip title="ボックスを追加">
				<IconButton aria-label="ボックスを追加" onClick={onAdd}>
					<AddIcon />
				</IconButton>
			</Tooltip>
			<Tooltip title="ボックスを複製">
				<IconButton
					aria-label="ボックスを複製"
					onClick={() => onDuplicate(active.id)}
				>
					<ContentCopyIcon />
				</IconButton>
			</Tooltip>
			<Tooltip title="名前を変更">
				<IconButton aria-label="名前を変更" onClick={openRename}>
					<EditIcon />
				</IconButton>
			</Tooltip>
			<Tooltip title="ボックスを削除">
				<span>
					<IconButton
						aria-label="ボックスを削除"
						onClick={() => setDeleteOpen(true)}
						disabled={profiles.length <= 1}
					>
						<DeleteIcon />
					</IconButton>
				</span>
			</Tooltip>

			<Dialog open={renameOpen} onClose={() => setRenameOpen(false)}>
				<DialogTitle>名前を変更</DialogTitle>
				<DialogContent>
					<TextField
						label="ボックス名"
						value={renameText}
						onChange={(e) => setRenameText(e.target.value)}
						autoFocus
						fullWidth
						sx={{ mt: 1 }}
					/>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setRenameOpen(false)}>キャンセル</Button>
					<Button
						variant="contained"
						onClick={commitRename}
						disabled={renameText.trim() === ""}
					>
						保存
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={deleteOpen} onClose={() => setDeleteOpen(false)}>
				<DialogTitle>ボックスを削除</DialogTitle>
				<DialogContent>
					<Typography variant="body2">
						「{active.name}」を削除しますか？
						このボックスのポケモンとチームの設定も一緒に消えます。
					</Typography>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setDeleteOpen(false)}>キャンセル</Button>
					<Button color="error" variant="contained" onClick={commitDelete}>
						削除
					</Button>
				</DialogActions>
			</Dialog>
		</Box>
	);
}
