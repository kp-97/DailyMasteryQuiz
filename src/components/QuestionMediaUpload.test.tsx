import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuestionMediaUpload } from "./QuestionMediaUpload";

const mockPickImageFile = vi.fn();
const mockImportQuestionImage = vi.fn();
const mockResolveMediaUrl = vi.fn();

vi.mock("../api/media", () => ({
  pickImageFile: (...args: unknown[]) => mockPickImageFile(...args),
  importQuestionImage: (...args: unknown[]) => mockImportQuestionImage(...args),
  resolveMediaUrl: (...args: unknown[]) => mockResolveMediaUrl(...args),
}));

describe("QuestionMediaUpload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("attaches a diagram via the file picker and import command", async () => {
    const onChangeImage = vi.fn();
    const onChangeAlt = vi.fn();
    const user = userEvent.setup();

    mockPickImageFile.mockResolvedValue("C:\\Users\\teacher\\cell.png");
    mockImportQuestionImage.mockResolvedValue({
      filename: "uuid-123.png",
      fullPath: "C:\\AppData\\media\\uuid-123.png",
    });

    render(
      <QuestionMediaUpload
        imageFilename={null}
        imageAlt=""
        onChangeImage={onChangeImage}
        onChangeAlt={onChangeAlt}
      />
    );

    await user.click(
      screen.getByRole("button", { name: /Attach Diagram \/ Photo/i })
    );

    await waitFor(() => {
      expect(mockPickImageFile).toHaveBeenCalledTimes(1);
      expect(mockImportQuestionImage).toHaveBeenCalledWith(
        "C:\\Users\\teacher\\cell.png"
      );
      expect(onChangeImage).toHaveBeenCalledWith("uuid-123.png");
    });
  });

  it("does nothing when the user cancels the file picker", async () => {
    const onChangeImage = vi.fn();
    const user = userEvent.setup();

    mockPickImageFile.mockResolvedValue(null);

    render(
      <QuestionMediaUpload
        imageFilename={null}
        imageAlt=""
        onChangeImage={onChangeImage}
        onChangeAlt={vi.fn()}
      />
    );

    await user.click(
      screen.getByRole("button", { name: /Attach Diagram \/ Photo/i })
    );

    await waitFor(() => {
      expect(mockPickImageFile).toHaveBeenCalledTimes(1);
    });
    expect(mockImportQuestionImage).not.toHaveBeenCalled();
    expect(onChangeImage).not.toHaveBeenCalled();
  });

  it("renders a resolved preview thumbnail and supports alt-text editing", async () => {
    const onChangeAlt = vi.fn();
    const user = userEvent.setup();

    mockResolveMediaUrl.mockResolvedValue("asset://localhost/media/uuid-123.png");

    render(
      <QuestionMediaUpload
        imageFilename="uuid-123.png"
        imageAlt="Cell diagram"
        onChangeImage={vi.fn()}
        onChangeAlt={onChangeAlt}
      />
    );

    const img = await screen.findByRole("img", { name: "Cell diagram" });
    expect(img).toHaveAttribute("src", "asset://localhost/media/uuid-123.png");
    expect(mockResolveMediaUrl).toHaveBeenCalledWith("uuid-123.png");

    const altInput = screen.getByLabelText(/Image Alt Text/i);
    await user.type(altInput, "!");
    expect(onChangeAlt).toHaveBeenCalledWith("Cell diagram!");
  });

  it("replaces and removes an attached image", async () => {
    const onChangeImage = vi.fn();
    const onChangeAlt = vi.fn();
    const user = userEvent.setup();

    mockResolveMediaUrl.mockResolvedValue("asset://localhost/media/old.png");
    mockPickImageFile.mockResolvedValue("C:\\Users\\teacher\\new.webp");
    mockImportQuestionImage.mockResolvedValue({
      filename: "new-uuid.webp",
      fullPath: "C:\\AppData\\media\\new-uuid.webp",
    });

    render(
      <QuestionMediaUpload
        imageFilename="old.png"
        imageAlt="Old diagram"
        onChangeImage={onChangeImage}
        onChangeAlt={onChangeAlt}
      />
    );

    await screen.findByRole("img", { name: "Old diagram" });

    await user.click(screen.getByRole("button", { name: /Replace/i }));
    await waitFor(() => {
      expect(onChangeImage).toHaveBeenCalledWith("new-uuid.webp");
    });

    await user.click(screen.getByRole("button", { name: /Remove/i }));
    expect(onChangeImage).toHaveBeenCalledWith(null);
    expect(onChangeAlt).toHaveBeenCalledWith("");
  });

  it("displays an error banner when importing fails", async () => {
    const onChangeImage = vi.fn();
    const user = userEvent.setup();

    mockPickImageFile.mockResolvedValue("C:\\Users\\teacher\\huge.png");
    mockImportQuestionImage.mockRejectedValue(
      new Error("Image file exceeds the maximum allowed size of 10 MB.")
    );

    render(
      <QuestionMediaUpload
        imageFilename={null}
        imageAlt=""
        onChangeImage={onChangeImage}
        onChangeAlt={vi.fn()}
      />
    );

    await user.click(
      screen.getByRole("button", { name: /Attach Diagram \/ Photo/i })
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Image file exceeds the maximum allowed size of 10 MB."
    );
    expect(onChangeImage).not.toHaveBeenCalled();
  });
});
