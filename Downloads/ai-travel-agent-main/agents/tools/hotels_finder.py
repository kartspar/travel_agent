import os
from typing import Optional
from ddgs import DDGS
from langchain.pydantic_v1 import BaseModel, Field
from langchain_core.tools import tool

# from pydantic import BaseModel, Field


class HotelsInput(BaseModel):
    q: str = Field(description='Location of the hotel')
    check_in_date: str = Field(description='Check-in date. The format is YYYY-MM-DD. e.g. 2024-06-22')
    check_out_date: str = Field(description='Check-out date. The format is YYYY-MM-DD. e.g. 2024-06-28')
    sort_by: Optional[int] = Field(8, description='Parameter is used for sorting the results. Default is sort by highest rating')
    adults: Optional[int] = Field(1, description='Number of adults. Default to 1.')
    children: Optional[int] = Field(0, description='Number of children. Default to 0.')
    rooms: Optional[int] = Field(1, description='Number of rooms. Default to 1.')
    hotel_class: Optional[str] = Field(
        None, description='Parameter defines to include only certain hotel class in the results. for example- 2,3,4')


class HotelsInputSchema(BaseModel):
    params: HotelsInput


@tool(args_schema=HotelsInputSchema)
def hotels_finder(params: HotelsInput):
    """
    Find hotels using DuckDuckGo search.

    Returns:
        str: Hotel search results as a string.
    """

    query = f"hotels in {params.q} from {params.check_in_date} to {params.check_out_date}"
    if params.hotel_class:
        query += f" {params.hotel_class}-star"
    if params.adults > 1:
        query += f" for {params.adults} adults"
    # Add more parameters to the query as needed

    try:
        with DDGS() as ddgs:
            results = ddgs.text(query, max_results=5)
            if results:
                hotel_info = []
                for r in results:
                    hotel_info.append(f"Title: {r['title']}\nLink: {r['href']}\nSnippet: {r['body']}\n---")
                return "\n".join(hotel_info)
            else:
                return "No hotel information found."
    except Exception as e:
        return f"Error during DuckDuckGo search: {e}"
