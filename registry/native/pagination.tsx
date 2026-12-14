import { AccessibleView } from "flyck/kit";
import { Button } from "./button";
import { Row } from "./layout";
import { Typography } from "./typography";
import { useDirectionalLayout } from "./direction";

export function Pagination({
  page,
  pageCount,
  onPageChange,
  disabled,
}: {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}) {
  const { flexDirection, previous, next } = useDirectionalLayout();
  if (!Number.isSafeInteger(page) || !Number.isSafeInteger(pageCount) || page < 1 || page > pageCount)
    throw new RangeError("Pagination requires a page between 1 and pageCount");
  return (
    <Row layout={{ flexDirection, justifyContent: "center" }}>
      <Button
        size="icon"
        variant="ghost"
        accessibilityLabel="Previous page"
        disabled={disabled || page === 1}
        onPress={() => onPageChange(page - 1)}
      >
        {previous}
      </Button>
      <AccessibleView accessibilityLabel={`Page ${page} of ${pageCount}`} layout={{ flexShrink: 1 }}>
        <Typography variant="small" textAlign="center">{`${page} / ${pageCount}`}</Typography>
      </AccessibleView>
      <Button
        size="icon"
        variant="ghost"
        accessibilityLabel="Next page"
        disabled={disabled || page === pageCount}
        onPress={() => onPageChange(page + 1)}
      >
        {next}
      </Button>
    </Row>
  );
}

export function PaginationLoadMore({
  onPress,
  loading,
  disabled,
  label = "Load more",
}: {
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <Button variant="outline" layout={{ alignSelf: "stretch" }} onPress={onPress} loading={loading} disabled={disabled}>
      {label}
    </Button>
  );
}
