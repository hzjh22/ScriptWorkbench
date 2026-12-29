import { expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { parseResults, TerminalOutputView } from "./TerminalOutputView";
import { RuntimeParameterEditor } from "./RuntimeParameterEditor";
import { openPath } from "@tauri-apps/plugin-opener";

vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => `asset://${path}` }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openPath: vi.fn(async () => {}) }));

it("keeps old login scripts working and refreshes repeated QR paths", () => {
  const output = 'QR image: "C:/My Scripts/登录.png"\r\n';
  const view = render(<TerminalOutputView output={output} stream="stdout" emptyText="" />);
  const src = screen.getByAltText("Telegram 登录二维码").getAttribute("src");
  expect(screen.getByText(/连接桌面设备/)).toBeTruthy();
  expect(openPath).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("打开二维码图片"));
  expect(openPath).toHaveBeenCalledWith("C:\\My Scripts\\登录.png");
  view.rerender(<TerminalOutputView output={output + output} stream="stdout" emptyText="" />);
  expect(screen.getByAltText("Telegram 登录二维码").getAttribute("src")).not.toBe(src);
  expect(parseResults("QR latest image: D:/code.png").image?.path).toBe("D:\\code.png");
  view.rerender(<TerminalOutputView output="" stream="stdout" emptyText="wait" />);
  expect(screen.queryByRole("img")).toBeNull();
});

it("uses only valid local images; coexists with progress and plain text", () => {
  const event = (path: string) => `@swb:${JSON.stringify({type: "image",path})}`;
  const output = [event("C:/result.png"),'@swb:{"type":"progress","value":34}',
    "@swb:bad", event("https://example.com/a.png"), event("C:/file.exe"), event("C:/../a.png"), "text"].join("\n");
  expect(parseResults(output)).toMatchObject({image:{path:"C:\\result.png"},progress:34});
  render(<TerminalOutputView output={output} stream="stderr" emptyText="" />);
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByText(/@swb:bad/)).toBeTruthy();
});

it("searches compact parameters and edits the original field, not the filtered index", () => {
  const parameters = Array.from({length:6}, (_, i) => ({
    name:`field${i}`,label:`第${i}项`,description:"",type:"text" as const,required:false,
    defaultValue:"",options:[],min:null,max:null,
  }));
  const onChange = vi.fn();
  render(<RuntimeParameterEditor parameters={parameters} onChange={onChange} />);
  expect(screen.queryByLabelText("field5 输入方式")).toBeNull();
  fireEvent.change(screen.getByLabelText("搜索参数"),{target:{value:"第5项"}});
  expect(screen.queryByText("第0项")).toBeNull();
  fireEvent.click(screen.getByText("第5项"));
  fireEvent.change(screen.getByLabelText("field5 输入方式"),{target:{value:"number"}});
  expect(onChange.mock.calls[0][0][5].type).toBe("number");
  expect(onChange.mock.calls[0][0][0].type).toBe("text");
});
